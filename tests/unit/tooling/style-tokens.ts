// Verificador de estilos del renderer solo con tokens (010 T003, §27.2: «prohibidos colores o tamaños sueltos en
// componentes»). Lo importan frontend-style-tokens.test.ts (el control) y su prueba adversarial.
// Es un control contra descuidos, no un intérprete de CSS: lee cada declaración y la compara con una lista de lo
// permitido por tipo de valor y por propiedad (L-020). Lo que no está en la lista se rechaza: un color con nombre, una
// unidad nueva o una función de color no pasan aunque nadie los haya previsto. Para permitir algo, se agrega acá.
// Los estilos de los componentes se sacan con el parser de TypeScript (L-010); el CSS es texto plano.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import ts from 'typescript';

import { toPosixPath, walkFiles } from '../../../scripts/tooling/files.ts';
import { REPO_ROOT } from './fixture-tree.ts';

const FRONTEND = join(REPO_ROOT, 'src/frontend');
// Por variable y no con un import estático: theme.ts usa tipos del DOM, que el tsconfig de las herramientas no carga.
const THEME_MODULE = join(FRONTEND, 'app/theme.ts');
const SPEC = /\.spec\.(?:ts|scss)$/u;
const STYLE_SHEET = /\.(?:css|scss)$/u;
const TS_SOURCE = /\.ts$/u;
const THEME_VAR = /var\(\s*(--(?:dbm|mat-sys)-[\w-]+)/gu;
const COMMENT = /\/\*[\s\S]*?\*\//gu;
const STRING = /'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"/gu;
const IMPORTANT = /!\s*important\b/gu;
// Piezas que cambian la profundidad de paréntesis: la apertura de un var() con su nombre y su coma opcional, o un
// paréntesis suelto. withoutVars las recorre una sola vez para dejar solo el respaldo, que se revisa como el resto.
const VAR_PIECE = /var\(\s*--[\w-]+\s*,?|[()]/gu;
// Piezas de un valor, en orden: un «#…» (color hexadecimal), un número con su unidad, o una palabra (función si sigue
// «(»). Lo demás (comas, barras, operadores, paréntesis de cierre) no lleva color ni tamaño.
const TOKEN = /(#[\w]*)|([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)([a-z%]*)|(-{0,2}[a-z_][\w-]*)(\()?/gu;

// Unidades que no son de la escala de diseño: porcentajes, tiempo, fracciones de grilla, ángulos y la ventana. Toda
// otra unidad (px, rem, em, ic, cap…) es un tamaño suelto, salvo el cero.
const UNITS: ReadonlySet<string> = new Set(['', '%', 's', 'ms', 'fr', 'deg', 'vw', 'vh', 'vi', 'vb', 'dvh', 'dvw']);
// La caja de 1 px de lo «oculto a la vista» (app-shell): es el idioma de accesibilidad, no un tamaño de diseño.
const HAIRLINE = '1px';
const HAIRLINE_PROPERTIES: ReadonlySet<string> = new Set(['inline-size', 'block-size', 'width', 'height']);
// Funciones que no crean colores: cálculo y grilla. rgb(), color-mix(), light-dark(), los degradados y los filtros no.
const FUNCTIONS: ReadonlySet<string> = new Set([
  'var',
  'calc',
  'min',
  'max',
  'clamp',
  'minmax',
  'fit-content',
  'inset',
]);
// Palabras clave que valen en cualquier propiedad: las globales de CSS y las de layout, texto y movimiento que usa el
// renderer. Ningún color con nombre ni tamaño con nombre (`large`). Una palabra nueva se agrega acá.
const KEYWORDS: ReadonlySet<string> = new Set(
  [
    'inherit initial unset revert none auto transparent currentcolor',
    'block inline-block flex inline-flex grid contents column row wrap nowrap',
    'start end center stretch flex-start flex-end space-between absolute relative sticky fixed hidden',
    'pointer anywhere pre-wrap tabular-nums light dark no-repeat underline wavy',
    'solid dashed dotted double ease ease-in-out linear infinite alternate',
  ].flatMap((group) => group.split(' ')),
);
// Anchos con nombre: solo en bordes, contornos y reglas de columnas.
const LINE_WIDTHS: ReadonlySet<string> = new Set(['thin', 'medium', 'thick']);
const LINE_PROPERTY = /^(?:border|outline|column-rule)(?:-[a-z-]+)?$/u;
// Nombres propios (de @keyframes) que una animación puede citar.
const NAMED_PROPERTY = /^animation(?:-name)?$/u;
// Colores del sistema: solo dentro de @media (forced-colors: active), donde son la forma correcta de pintar.
const SYSTEM_COLORS: ReadonlySet<string> = new Set(
  'canvas canvastext linktext graytext highlight highlighttext buttonface buttontext buttonborder field fieldtext mark marktext'.split(
    ' ',
  ),
);

/** Dónde está una declaración: su propiedad, en minúsculas, y si está dentro de un bloque de colores forzados. */
interface Declaration {
  readonly property: string;
  readonly forcedColors: boolean;
}

/**
 * Nombres de las propiedades que define el tema.
 *
 * @returns Los nombres, con el prefijo.
 * Efectos: importa `app/theme.ts` por una variable, en tiempo de ejecución. Porqué no es un `import` estático: ese módulo
 * usa tipos del DOM que el `tsconfig` de las herramientas no carga.
 */
export async function themeNames(): Promise<ReadonlySet<string>> {
  const theme = (await import(THEME_MODULE)) as { themeProperties: () => ReadonlyMap<string, string> };
  return new Set(theme.themeProperties().keys());
}

/**
 * Textos de la opción `styles` de los decoradores `@Component` de un archivo.
 *
 * @param file - Ruta absoluta.
 * @returns Cada texto de estilos; uno que no es un literal vuelve como una declaración que el verificador rechaza.
 * Efectos: lee el archivo del disco y lo parsea con el parser de TypeScript. Porqué con el parser y no con una expresión
 * regular: un texto con alias o saltos de línea no se escapa del control (L-010).
 */
function componentStyles(file: string): string[] {
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const found: string[] = [];
  /**
   * Recorre el árbol del archivo y junta los textos de cada `styles:` de propiedad.
   *
   * Porqué recorre todo el árbol y no solo los decoradores: `styles` puede aparecer en cualquier objeto literal, y
   * un estilo que el control no ve es un estilo que no se revisa. Efectos: agrega a `found` (acumulador de la función
   * externa). Un valor que no es literal entra como una declaración de color que el verificador sí rechaza.
   *
   * @param node - Nodo del árbol de TypeScript a revisar; sus hijos se recorren después.
   */
  const visit = (node: ts.Node): void => {
    if (ts.isPropertyAssignment(node) && node.name.getText(source) === 'styles') {
      const values = ts.isArrayLiteralExpression(node.initializer) ? node.initializer.elements : [node.initializer];
      for (const value of values) {
        found.push(ts.isStringLiteralLike(value) ? value.text : `/* no literal */ color: ${value.getText(source)};`);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

/**
 * Los estilos del renderer: los `styles` de los componentes y las hojas .css/.scss, sin las pruebas.
 *
 * @returns Pares archivo relativo → texto CSS.
 * Efectos: lee del disco cada archivo de `src/frontend` que no sea de prueba. Porqué se excluyen los `.spec`: sus estilos
 * no llegan al build, así que no pueden romper la UI que se entrega.
 * Complejidad: O(b) en tiempo y memoria; b = bytes leídos de src/frontend (cada archivo se lee y se parsea una vez).
 */
export function frontendStyles(): [string, string][] {
  const styles: [string, string][] = [];
  for (const file of walkFiles(FRONTEND)) {
    const relative = toPosixPath(REPO_ROOT, file);
    if (SPEC.test(file)) {
      continue;
    }
    if (STYLE_SHEET.test(file)) {
      styles.push([relative, readFileSync(file, 'utf8')]);
    } else if (TS_SOURCE.test(file)) {
      for (const css of componentStyles(file)) {
        styles.push([relative, css]);
      }
    }
  }
  return styles;
}

/**
 * Cambia cada var() de un valor por su respaldo (o por nada), también las anidadas: el respaldo se revisa igual.
 *
 * @param value - Valor CSS, en minúsculas.
 * @returns El valor sin var(): cada apertura y su paréntesis de cierre quedan como un espacio.
 * Complejidad: O(c) en tiempo y O(p) en memoria; c = largo del valor, p = profundidad de paréntesis.
 */
function withoutVars(value: string): string {
  // Un elemento por paréntesis abierto: `true` si lo abrió un var(), cuyo cierre también se quita.
  const openedByVar: boolean[] = [];
  return value.replace(VAR_PIECE, (piece) => {
    if (piece === '(') {
      openedByVar.push(false);
      return piece;
    }
    if (piece === ')') {
      return openedByVar.pop() === true ? ' ' : piece;
    }
    openedByVar.push(true);
    return ' ';
  });
}

/**
 * Si una palabra está permitida en la declaración.
 *
 * @param word - Palabra, en minúsculas.
 * @param at - Propiedad y contexto de la declaración.
 * @returns `true` si está en la lista de lo permitido para ese lugar.
 */
function allowedWord(word: string, at: Declaration): boolean {
  return (
    KEYWORDS.has(word) ||
    (LINE_WIDTHS.has(word) && LINE_PROPERTY.test(at.property)) ||
    NAMED_PROPERTY.test(at.property) ||
    (at.forcedColors && SYSTEM_COLORS.has(word))
  );
}

/**
 * Problema de un número con unidad, si lo tiene.
 *
 * @param number - El número, con su signo.
 * @param unit - La unidad, en minúsculas (vacía si no tiene).
 * @param at - Propiedad y contexto de la declaración.
 * @returns El texto del problema, o `undefined`.
 */
function dimensionProblem(number: string, unit: string, at: Declaration): string | undefined {
  const allowed =
    UNITS.has(unit) ||
    Number(number) === 0 ||
    (`${number}${unit}` === HAIRLINE && HAIRLINE_PROPERTIES.has(at.property));
  return allowed ? undefined : `tamaño suelto en ${at.property}: ${number}${unit}`;
}

/**
 * Problema de una palabra del valor, si lo tiene: una función fuera de `FUNCTIONS` o una palabra fuera de lo permitido.
 *
 * @param word - Palabra, en minúsculas.
 * @param isCall - Si la sigue «(», es decir, si es una función.
 * @param at - Propiedad y contexto de la declaración.
 * @returns El texto del problema, o `undefined`.
 */
function wordProblem(word: string, isCall: boolean, at: Declaration): string | undefined {
  if (isCall) {
    return FUNCTIONS.has(word) ? undefined : `función que el control no permite en ${at.property}: ${word}()`;
  }
  return allowedWord(word, at) ? undefined : `palabra que el control no permite en ${at.property}: ${word}`;
}

/**
 * Problemas del valor de una declaración, pieza por pieza.
 *
 * @param value - Valor, sin comentarios.
 * @param at - Propiedad y contexto de la declaración.
 * @returns Un texto por problema.
 * Complejidad: O(c); c = largo del valor.
 */
function valueProblems(value: string, at: Declaration): string[] {
  const text = withoutVars(value.replace(STRING, ' ').replace(IMPORTANT, ' ').toLowerCase());
  const problems: (string | undefined)[] = [];
  for (const [, hex, number, unit = '', word = '', call] of text.matchAll(TOKEN)) {
    if (hex !== undefined) {
      problems.push(`color suelto en ${at.property}: ${hex}`);
    } else if (number !== undefined) {
      problems.push(dimensionProblem(number, unit, at));
    } else {
      problems.push(wordProblem(word, call !== undefined, at));
    }
  }
  return problems.filter((problem) => problem !== undefined);
}

/**
 * Problemas de las declaraciones de un texto CSS, con el contexto de colores forzados de cada bloque.
 *
 * @param text - Texto CSS sin comentarios.
 * @returns Un texto por problema.
 * Complejidad: O(c); c = largo del texto.
 */
function declarationProblems(text: string): string[] {
  const problems: string[] = [];
  // Cada bloque abierto anota si está dentro de colores forzados (hereda del bloque que lo contiene).
  const forced: boolean[] = [false];
  // Cada trozo termina en su delimitador: con «{» es un selector o una regla @; con «;» o «}», una declaración.
  for (const piece of text.split(/(?<=[{};])/u)) {
    const inForced = forced.at(-1) ?? false;
    if (piece.endsWith('{')) {
      forced.push(inForced || piece.toLowerCase().includes('forced-colors'));
      continue;
    }
    const colon = piece.indexOf(':');
    if (colon >= 0) {
      const at = { property: piece.slice(0, colon).trim().toLowerCase(), forcedColors: inForced };
      problems.push(...valueProblems(piece.slice(colon + 1).replace(/[;}]$/u, ''), at));
    }
    if (piece.endsWith('}') && forced.length > 1) {
      forced.pop();
    }
  }
  return problems;
}

/**
 * Problemas de un texto CSS: colores y tamaños sueltos, y propiedades del tema que no existen.
 *
 * @param css - Texto CSS.
 * @param defined - Propiedades que define el tema.
 * @returns Un texto por problema.
 * Complejidad: O(c); c = largo del texto.
 */
export function styleProblems(css: string, defined: ReadonlySet<string>): string[] {
  const text = css.replace(COMMENT, ' ');
  const problems: string[] = [];
  for (const [, name = ''] of text.matchAll(THEME_VAR)) {
    if (!defined.has(name)) {
      problems.push(`propiedad que el tema no define: ${name}`);
    }
  }
  problems.push(...declarationProblems(text));
  return problems;
}
