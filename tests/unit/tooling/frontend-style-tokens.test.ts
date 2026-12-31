// Estilos del renderer solo con tokens (010 T003, §27.2: «prohibidos colores o tamaños sueltos en componentes»): los
// `styles` de cada @Component de src/frontend y sus hojas .css/.scss no escriben colores ni longitudes sueltas, y toda
// propiedad `--dbm-*` o `--mat-sys-*` que leen la define el tema (`themeProperties()` de app/theme.ts). Un nombre mal
// escrito (`--dbm-space-5`, que la escala no tiene) deja el valor vacío sin ningún error en el navegador.
// Los estilos se sacan con el parser de TypeScript (L-010); el CSS es texto plano y se lee por declaraciones.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import ts from 'typescript';
import { describe, expect, it } from 'vitest';

import { toPosixPath, walkFiles } from '../../../scripts/tooling/files.ts';
import { REPO_ROOT } from './fixture-tree.ts';

const FRONTEND = join(REPO_ROOT, 'src/frontend');
// Por variable y no con un import estático: theme.ts usa tipos del DOM, que el tsconfig de las herramientas no carga.
const THEME_MODULE = join(FRONTEND, 'app/theme.ts');
const SPEC = /\.spec\.(?:ts|scss)$/u;
const STYLE_SHEET = /\.(?:css|scss)$/u;
const TS_SOURCE = /\.ts$/u;
const THEME_VAR = /var\(\s*(--(?:dbm|mat-sys)-[\w-]+)/gu;
const HEX_COLOR = /#[0-9a-f]{3,8}\b/iu;
const COLOR_FUNCTION = /\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix|light-dark)\(/iu;
// Longitudes absolutas o relativas a la letra; las de la ventana (`100dvh`) son de layout, no de la escala.
const LENGTH = /(?<![\w.#-])(\d*\.?\d+)(px|rem|em|pt|pc|cm|mm|in|q|ch|ex|lh|rlh)\b/giu;
// La caja de 1 px de lo «oculto a la vista» (app-shell): es el idioma de accesibilidad, no un tamaño de diseño.
const HAIRLINE = '1px';
const HAIRLINE_PROPERTIES: ReadonlySet<string> = new Set(['inline-size', 'block-size', 'width', 'height']);
const BORDER_SHORTHAND = /^(?:border|outline)(?:-(?:top|right|bottom|left|block|inline)(?:-(?:start|end))?)?$/u;
const COLOR_SHORTHANDS: ReadonlySet<string> = new Set([
  'color',
  'background',
  'fill',
  'stroke',
  'box-shadow',
  'text-shadow',
]);
// Lista de lo permitido (L-020) en una propiedad de color, fuera de var(): estilos de línea, anchos con nombre y
// palabras clave globales. Un color con nombre (`gray`, `white`) no está.
const COLOR_KEYWORDS: ReadonlySet<string> = new Set([
  'none',
  'transparent',
  'currentcolor',
  'inherit',
  'initial',
  'unset',
  'revert',
  'solid',
  'dashed',
  'dotted',
  'double',
  'thin',
  'medium',
  'thick',
  'inset',
]);

/**
 * Nombres de las propiedades que define el tema.
 *
 * @returns Los nombres, con el prefijo.
 */
async function themeNames(): Promise<ReadonlySet<string>> {
  const theme = (await import(THEME_MODULE)) as { themeProperties: () => ReadonlyMap<string, string> };
  return new Set(theme.themeProperties().keys());
}

/**
 * Textos de la opción `styles` de los decoradores `@Component` de un archivo.
 *
 * @param file - Ruta absoluta.
 * @returns Cada texto de estilos.
 */
function componentStyles(file: string): string[] {
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const found: string[] = [];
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
 */
function frontendStyles(): [string, string][] {
  const styles: [string, string][] = [];
  for (const file of walkFiles(FRONTEND)) {
    const relative = toPosixPath(REPO_ROOT, file);
    if (SPEC.test(file)) {
      continue;
    }
    if (STYLE_SHEET.test(file)) {
      styles.push([relative, readFileSync(file, 'utf8')]);
    } else if (TS_SOURCE.test(file)) {
      styles.push(...componentStyles(file).map((css): [string, string] => [relative, css]));
    }
  }
  return styles;
}

/**
 * Cambia cada var() de un valor por su respaldo (o por nada), también las anidadas: el respaldo se revisa igual.
 *
 * @param value - Valor CSS.
 * @returns El valor sin var().
 */
function withoutVars(value: string): string {
  let current = value;
  let previous = '';
  while (current !== previous) {
    previous = current;
    current = current.replace(
      /var\(\s*--[\w-]+\s*(?:,([^()]*))?\)/gu,
      (_call, fallback?: string) => ` ${fallback ?? ''} `,
    );
  }
  return current;
}

/**
 * Si una propiedad lleva un color.
 *
 * @param property - Nombre, en minúsculas.
 * @returns `true` si es de color.
 */
function isColorProperty(property: string): boolean {
  return property.endsWith('-color') || COLOR_SHORTHANDS.has(property) || BORDER_SHORTHAND.test(property);
}

/**
 * Problemas de una declaración CSS.
 *
 * @param property - Nombre de la propiedad, en minúsculas.
 * @param value - Valor.
 * @returns Un texto por problema.
 */
function declarationProblems(property: string, value: string): string[] {
  const problems: string[] = [];
  if (HEX_COLOR.test(value) || COLOR_FUNCTION.test(value)) {
    problems.push(`color suelto en ${property}: ${value}`);
  }
  for (const [length, number] of value.matchAll(LENGTH)) {
    const allowed = Number(number) === 0 || (length === HAIRLINE && HAIRLINE_PROPERTIES.has(property));
    if (!allowed) {
      problems.push(`tamaño suelto en ${property}: ${length}`);
    }
  }
  if (isColorProperty(property)) {
    const words =
      withoutVars(value)
        .toLowerCase()
        .match(/[a-z][a-z-]*/gu) ?? [];
    for (const word of words.filter((candidate) => !COLOR_KEYWORDS.has(candidate))) {
      problems.push(`color con nombre en ${property}: ${word}`);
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
function styleProblems(css: string, defined: ReadonlySet<string>): string[] {
  const text = css.replace(/\/\*[\s\S]*?\*\//gu, ' ');
  const problems: string[] = [];
  for (const [, name = ''] of text.matchAll(THEME_VAR)) {
    if (!defined.has(name)) {
      problems.push(`propiedad que el tema no define: ${name}`);
    }
  }
  // Cada trozo termina en su delimitador: con «{» es un selector o una regla @; con «;» o «}», una declaración.
  for (const piece of text.split(/(?<=[{};])/u)) {
    const colon = piece.indexOf(':');
    if (piece.endsWith('{') || colon < 0) {
      continue;
    }
    const property = piece.slice(0, colon).trim().toLowerCase();
    problems.push(...declarationProblems(property, piece.slice(colon + 1, -1).trim()));
  }
  return problems;
}

describe('estilos del renderer: solo tokens del tema (§27.2)', () => {
  it('ningún componente ni hoja de estilos usa colores o tamaños sueltos ni propiedades que el tema no define', async () => {
    const defined = await themeNames();
    const styles = frontendStyles();
    const problems = styles.flatMap(([file, css]) =>
      styleProblems(css, defined).map((problem) => `${file}: ${problem}`),
    );

    // Control positivo: el recorrido encontró los estilos de los componentes y de styles.css.
    const files = new Set(styles.map(([file]) => file));
    expect(files).toContain('src/frontend/styles.css');
    expect(files).toContain('src/frontend/shared-ui/atoms/button/button.ts');
    expect(files).toContain('src/frontend/shared-ui/templates/app-shell/app-shell.ts');
    expect(problems).toEqual([]);
  });

  it('el tema define las propiedades que se leen de verdad (control del conjunto)', async () => {
    const defined = await themeNames();

    for (const name of ['--dbm-color-text', '--dbm-space-4', '--dbm-radius', '--mat-sys-body-medium']) {
      expect(defined).toContain(name);
    }
    expect(defined).not.toContain('--dbm-space-5');
  });

  it.each<[string, string]>([
    ['hexadecimal', '.a { color: #fff; }'],
    ['rgb', '.a { background: rgb(0 0 0 / 50%); }'],
    ['light-dark fuera del tema', '.a { color: light-dark(white, black); }'],
    ['color con nombre', '.a { background-color: gray; }'],
    ['color con nombre en un borde', '.a { border-inline-start: thin solid red; }'],
    ['color con nombre como respaldo de var()', '.a { color: var(--dbm-color-text, black); }'],
    ['tamaño en px', '.a { margin: 13px; }'],
    ['tamaño en rem', '.a { font-size: 0.9rem; }'],
    ['1px fuera de la caja oculta', '.a { border: 1px solid var(--dbm-color-border); }'],
    ['paso de espaciado que no existe', '.a { gap: var(--dbm-space-5); }'],
    ['rol de color mal escrito', '.a { color: var(--dbm-color-txt); }'],
    ['propiedad de Material que no existe', '.a { font: var(--mat-sys-body-huge); }'],
    ['estilo que no es un literal', '/* no literal */ color: estilos;'],
  ])('rechaza: %s', async (_name, css) => {
    expect(styleProblems(css, await themeNames())).not.toEqual([]);
  });

  it.each<[string, string]>([
    ['tokens y palabras clave', '.a { border: thin solid var(--dbm-color-border); color: var(--dbm-color-text); }'],
    ['cero y porcentajes', '.a { margin: 0; inline-size: 60%; inset-block-start: 0px; }'],
    ['caja oculta de 1 px', '.a { position: absolute; inline-size: 1px; block-size: 1px; clip-path: inset(50%); }'],
    ['alto de la ventana', ':host { min-block-size: 100dvh; }'],
    ['calc con tokens', '.a { max-inline-size: calc(100% - 2 * var(--dbm-space-2)); }'],
    [
      'animación y media',
      '@media (prefers-reduced-motion: no-preference) { .a { animation: p 1.5s ease-in-out infinite; } }',
    ],
    ['propiedad propia de Material con token', '.a { --mat-button-filled-container-shape: var(--dbm-radius); }'],
    ['selector con pseudoclase', '.a:last-child:not(:first-child) { color: currentColor; }'],
    ['comentario con un color', '/* antes era #fff y 13px */ .a { color: var(--dbm-color-text); }'],
  ])('permite: %s', async (_name, css) => {
    expect(styleProblems(css, await themeNames())).toEqual([]);
  });
});
