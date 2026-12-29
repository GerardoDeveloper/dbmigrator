// Revisión de un archivo TS o JS con el parser de TypeScript: separa comentarios, strings, identificadores y código,
// así cada regla mira solo lo que le corresponde (una directiva solo cuenta en un comentario; un string que contiene
// «console.log» no es una llamada; el código que sigue a un comentario no lo justifica).
import ts from 'typescript';

import { codeRule } from './code-rules.ts';
import { commentRules } from './comment-rules.ts';
import { findEngineMatch, namesPg } from './engine-names.ts';
import type { Hit } from './rules.ts';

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

export const SCRIPT_EXTENSIONS: ReadonlySet<string> = new Set(SCRIPT_KINDS.keys());

export interface ScriptSource {
  readonly path: string;
  readonly extension: string;
  readonly text: string;
  // Nombres de motores tolerados en el archivo; undefined = la regla de motores no aplica.
  readonly engines: ReadonlySet<string> | undefined;
}

interface ScanState {
  readonly file: ts.SourceFile;
  readonly engines: ReadonlySet<string> | undefined;
  readonly hit: Hit;
}

const lineOf = (state: ScanState, position: number): number =>
  state.file.getLineAndCharacterOfPosition(position).line + 1;

// Texto de un token hoja que puede nombrar un motor: identificadores, literales (ya decodificados) y texto de JSX.
function leafText(node: ts.Node): string | undefined {
  if (ts.isIdentifier(node) || ts.isPrivateIdentifier(node) || ts.isJsxText(node)) {
    return node.text;
  }
  return ts.isLiteralExpression(node) || ts.isTemplateLiteralToken(node) ? node.text : undefined;
}

function checkEngine(state: ScanState, text: string, base: number): void {
  if (state.engines === undefined) {
    return;
  }
  const match = findEngineMatch(text, state.engines);
  if (match !== undefined) {
    state.hit('engine-name-outside-plugins', lineOf(state, base + match.index), match.name);
  }
}

// Fin del comentario que empieza en `start`, o undefined si ahí no empieza uno. Un comentario sin cerrar llega a `to`.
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

function checkComment(state: ScanState, start: number, end: number): void {
  const block = state.file.text.startsWith('/*', start);
  const valueEnd = block && state.file.text.endsWith('*/', end) ? end - 2 : end;
  const value = state.file.text.slice(start + 2, Math.max(start + 2, valueEnd));
  for (const rule of commentRules({ value, block })) {
    state.hit(rule, lineOf(state, start));
  }
  checkEngine(state, value, start + 2);
}

// Comentarios de la trivia [from, to) que precede a un token: fuera de ellos solo hay espacios (y el shebang al
// principio del archivo). Complejidad: O(to - from).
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

function scanNode(state: ScanState, node: ts.Node): void {
  const rule = codeRule(node);
  if (rule !== undefined) {
    state.hit(rule, lineOf(state, node.getStart(state.file)));
  }
}

// Recorre todos los nodos y tokens del archivo con una pila explícita (un árbol muy profundo no agota la pila de
// llamadas). Los comentarios salen de la trivia de cada token hoja, que cubre el archivo entero sin solaparse.
// Complejidad: O(c), c = caracteres del archivo (cada nodo y cada carácter de trivia se visita una vez).
export function scanScript(source: ScriptSource, hit: Hit): void {
  const kind = SCRIPT_KINDS.get(source.extension) ?? ts.ScriptKind.TS;
  const options = { languageVersion: ts.ScriptTarget.Latest, jsDocParsingMode: ts.JSDocParsingMode.ParseNone };
  const file = ts.createSourceFile(source.path, source.text, options, true, kind);
  const state: ScanState = { file, engines: source.engines, hit };
  const pending: ts.Node[] = [file];
  for (let node = pending.pop(); node !== undefined; node = pending.pop()) {
    const children = node.getChildren(file);
    if (children.length === 0) {
      scanLeaf(state, node);
      continue;
    }
    scanNode(state, node);
    for (const child of children) {
      pending.push(child);
    }
  }
}
