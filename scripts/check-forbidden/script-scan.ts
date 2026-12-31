// Revisión de un archivo TS o JS con el parser de TypeScript: separa comentarios, strings, identificadores y código,
// así cada regla mira solo lo que le corresponde (una directiva solo cuenta en un comentario; un string que contiene
// «console.log» no es una llamada; el código que sigue a un comentario no lo justifica).
import ts from 'typescript';

import { codeRule } from './code-rules.ts';
import { commentRules } from './comment-rules.ts';
import { findEngineMatch, namesPg } from './engine-names.ts';
import { privacyRule } from './privacy-rules.ts';
import type { Hit } from './rules.ts';
import { singletonRule, singletonScope, type SingletonScope } from './singleton-rules.ts';
import { codeContextOf, type CodeContext } from './test-apis.ts';

const SCRIPT_KINDS: ReadonlyMap<string, ts.ScriptKind> = new Map([
  ['.ts', ts.ScriptKind.TS],
  ['.mts', ts.ScriptKind.TS],
  ['.cts', ts.ScriptKind.TS],
  ['.tsx', ts.ScriptKind.TSX],
  ['.js', ts.ScriptKind.JS],
  ['.mjs', ts.ScriptKind.JS],
  ['.cjs', ts.ScriptKind.JS],
  ['.jsx', ts.ScriptKind.JSX],
]);

/** Extensiones de TS y JS que se revisan con el parser de TypeScript. */
export const SCRIPT_EXTENSIONS: ReadonlySet<string> = new Set(SCRIPT_KINDS.keys());

/**
 * Un archivo TS o JS listo para revisar.
 */
export interface ScriptSource {
  /** Ruta relativa a la raíz, con barras «/». */
  readonly path: string;
  /** Extensión con punto («.ts», «.mjs»…); decide cómo parsear el texto. */
  readonly extension: string;
  /** Contenido completo del archivo. */
  readonly text: string;
  /** Nombres de motores tolerados en el archivo. `undefined` = la regla de motores no aplica. */
  readonly engines: ReadonlySet<string> | undefined;
}

/** Estado compartido por las funciones de un mismo recorrido de archivo. */
interface ScanState {
  readonly file: ts.SourceFile;
  /** APIs de prueba de Vitest del archivo, calculadas una vez con `codeContextOf` antes del recorrido. */
  readonly code: CodeContext;
  /** Reglas de singleton que valen para el archivo; `undefined` fuera del código de producto. */
  readonly singletons: SingletonScope | undefined;
  readonly engines: ReadonlySet<string> | undefined;
  readonly hit: Hit;
}

/**
 * Convierte una posición del texto en su número de línea.
 *
 * @param state - Estado del recorrido con el archivo parseado.
 * @param position - Posición de carácter dentro del texto.
 * @returns Número de línea, desde 1.
 */
const lineOf = (state: ScanState, position: number): number =>
  state.file.getLineAndCharacterOfPosition(position).line + 1;

/**
 * Devuelve el texto de un token hoja que puede nombrar un motor.
 *
 * @param node - Nodo hoja del árbol.
 * @returns Identificadores, literales ya decodificados y texto de JSX. `undefined` para el resto de los tokens.
 *
 * Por qué: el texto decodificado es el que ve el programa, así que un escape no oculta un nombre.
 */
function leafText(node: ts.Node): string | undefined {
  if (ts.isIdentifier(node) || ts.isPrivateIdentifier(node) || ts.isJsxText(node)) {
    return node.text;
  }
  return ts.isLiteralExpression(node) || ts.isTemplateLiteralToken(node) ? node.text : undefined;
}

/**
 * Informa el primer nombre de motor no tolerado que aparezca en un texto.
 *
 * @param state - Estado del recorrido; si `engines` es `undefined`, no hace nada.
 * @param text - Texto a revisar.
 * @param base - Posición del texto dentro del archivo, para calcular la línea.
 *
 * Efectos: informa con `state.hit`, a lo sumo una vez por llamada.
 */
function checkEngine(state: ScanState, text: string, base: number): void {
  if (state.engines === undefined) {
    return;
  }
  const match = findEngineMatch(text, state.engines);
  if (match !== undefined) {
    state.hit('engine-name-outside-plugins', lineOf(state, base + match.index), match.name);
  }
}

/**
 * Calcula dónde termina el comentario que empieza en `start`.
 *
 * @param text - Texto completo del archivo.
 * @param start - Posición de la barra inicial del comentario.
 * @param to - Límite de la trivia que se recorre. Nunca se devuelve una posición mayor.
 * @returns La posición siguiente al comentario, o `undefined` si ahí no empieza uno. Un comentario sin
 * cerrar termina en `to`.
 */
function commentEnd(text: string, start: number, to: number): number | undefined {
  if (text.startsWith('//', start)) {
    const newline = text.indexOf('\n', start);
    return newline === -1 || newline > to ? to : newline;
  }
  if (text.startsWith('/*', start)) {
    const close = text.indexOf('*/', start + 2);
    return close === -1 || close + 2 > to ? to : close + 2;
  }
  return undefined;
}

/**
 * Aplica las reglas de comentario y de motores a un comentario del archivo.
 *
 * @param state - Estado del recorrido.
 * @param start - Posición donde empieza el comentario, con sus delimitadores.
 * @param end - Posición donde termina el comentario.
 *
 * Efectos: informa con `state.hit` las directivas rotas y los nombres de motor del texto del comentario.
 */
function checkComment(state: ScanState, start: number, end: number): void {
  const block = state.file.text.startsWith('/*', start);
  const valueEnd = block && state.file.text.endsWith('*/', end) ? end - 2 : end;
  const value = state.file.text.slice(start + 2, Math.max(start + 2, valueEnd));
  for (const rule of commentRules({ value, block })) {
    state.hit(rule, lineOf(state, start));
  }
  checkEngine(state, value, start + 2);
}

/**
 * Revisa los comentarios de la trivia que precede a un token.
 *
 * @param state - Estado del recorrido.
 * @param from - Inicio de la trivia (posición siguiente al token anterior).
 * @param to - Inicio del token: la trivia es [from, to).
 *
 * Por qué: fuera de los comentarios la trivia solo tiene espacios, salvo el shebang al principio del archivo,
 * que se saltea. Así cada comentario se visita una sola vez.
 * Complejidad: O(to - from).
 */
function scanTrivia(state: ScanState, from: number, to: number): void {
  const text = state.file.text;
  let position = from === 0 && text.startsWith('#!') ? Math.max(text.indexOf('\n'), 0) : from;
  while (position < to) {
    const end = commentEnd(text, position, to);
    if (end === undefined) {
      position += 1;
      continue;
    }
    checkComment(state, position, end);
    position = end;
  }
}

/**
 * Revisa un token hoja: su trivia previa, su texto como nombre de motor y los módulos «pg».
 *
 * @param state - Estado del recorrido.
 * @param node - Token hoja del árbol. Las listas vacías de sintaxis se omiten.
 *
 * Efectos: informa con `state.hit`. La trivia de cada token se revisa una sola vez.
 */
function scanLeaf(state: ScanState, node: ts.Node): void {
  if (node.kind === ts.SyntaxKind.SyntaxList) {
    // Lista vacía: su trivia es la del token que la sigue, que la revisa una sola vez.
    return;
  }
  const start = node.getStart(state.file);
  scanTrivia(state, node.pos, start);
  const text = leafText(node);
  if (text === undefined) {
    return;
  }
  checkEngine(state, text, start);
  const nameOrModule = ts.isIdentifier(node) || ts.isStringLiteralLike(node);
  if (state.engines !== undefined && nameOrModule && namesPg(text)) {
    state.hit('engine-name-outside-plugins', lineOf(state, start), text);
  }
}

/**
 * Aplica las reglas de código, de privacidad (`user-data-in-request`) y de singleton global (`global-singleton`) a un
 * nodo del árbol, sea intermedio o una hoja.
 *
 * @param state - Estado del recorrido, con el contexto de las APIs de prueba del archivo.
 * @param node - Nodo a revisar, cualquiera: también un identificador suelto.
 *
 * Efectos: informa con `state.hit` si el nodo rompe una regla de código, de privacidad o de singleton global.
 *
 * Por qué: un `console` suelto («const out = console») es una hoja, y solo se ve si la regla corre sobre todos
 * los nodos. `scanScript` la llama para cada nodo, no solo para los intermedios.
 * Complejidad: O(1) por nodo, salvo lo que suma `codeRule` (n = largo de la cadena de accesos) y `privacyRule`, que
 * mira solo los literales (O(c), c = caracteres del literal).
 */
function scanNode(state: ScanState, node: ts.Node): void {
  const rule = codeRule(node, state.code);
  if (rule !== undefined) {
    state.hit(rule, lineOf(state, node.getStart(state.file)));
  }
  if (privacyRule(node)) {
    state.hit('user-data-in-request', lineOf(state, node.getStart(state.file)));
  }
  if (state.singletons !== undefined && singletonRule(node, state.singletons)) {
    state.hit('global-singleton', lineOf(state, node.getStart(state.file)));
  }
}

/**
 * Parsea un archivo TS o JS y aplica sus reglas de código, de comentario, de motores, de privacidad y de singleton
 * global sobre el árbol sintáctico.
 *
 * @param source - Archivo a revisar, con su ruta, su extensión, su contenido y los motores tolerados. Una extensión
 * que no está en la tabla se parsea como TS.
 * @param hit - Destino de las reglas rotas, con su línea.
 *
 * Efectos: solo informa con `hit`. No lee ni escribe disco.
 *
 * Por qué: el árbol distingue comentario, string, identificador y código. Así una directiva solo cuenta en un
 * comentario, y un string con «console.log» no es una llamada. Los comentarios salen de la trivia de cada token
 * hoja, que cubre el archivo entero sin solaparse. JSDoc no se parsea (`jsDocParsingMode` en `ParseNone`): el texto
 * de un comentario de documentación llega como trivia, igual que cualquier otro comentario. La pila es explícita: un
 * árbol muy profundo no agota la pila de llamadas.
 *
 * Complejidad: O(c); n = c, caracteres del archivo (cada nodo y cada carácter de trivia se visita una vez).
 */
export function scanScript(source: ScriptSource, hit: Hit): void {
  const kind = SCRIPT_KINDS.get(source.extension) ?? ts.ScriptKind.TS;
  const options = { languageVersion: ts.ScriptTarget.Latest, jsDocParsingMode: ts.JSDocParsingMode.ParseNone };
  const file = ts.createSourceFile(source.path, source.text, options, true, kind);
  const singletons = singletonScope(source.path, file);
  const state: ScanState = { file, code: codeContextOf(file), singletons, engines: source.engines, hit };
  const pending: ts.Node[] = [file];
  for (let node = pending.pop(); node !== undefined; node = pending.pop()) {
    // Las reglas de código miran también las hojas: un identificador `console` suelto es una hoja.
    scanNode(state, node);
    const children = node.getChildren(file);
    if (children.length === 0) {
      scanLeaf(state, node);
      continue;
    }
    for (const child of children) {
      pending.push(child);
    }
  }
}
