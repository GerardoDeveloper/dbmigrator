// Piezas comunes de los controles que exigen pruebas propias (015 T033(f) para los módulos de lib y T032(c) para los
// componentes de shared-ui): qué nodo del AST es un caso de prueba y qué import carga un módulo de verdad.
import ts from 'typescript';

import { rootIdentifier } from './member-chain.ts';

// APIs de Vitest que agrupan o miden pero no son un caso: un describe vacío no prueba nada.
const NOT_CASES: ReadonlySet<string> = new Set(['describe', 'suite', 'bench']);

/**
 * Indica si un argumento de una llamada de prueba puede ser el cuerpo del caso.
 *
 * Por qué: el cuerpo se escribe en la llamada o se pasa por nombre (`it('x', addsTheHeader)`). El primer
 * argumento es el nombre del caso, y `undefined` no cuenta como cuerpo.
 *
 * @param arg - Argumento de la llamada, ya como expresión del AST de TypeScript.
 * @param index - Posición del argumento en la llamada; el cero es el nombre del caso.
 * @returns `true` si `arg` es una función escrita en la llamada, en cualquier posición; o un identificador distinto
 * de `undefined` fuera de la posición cero.
 */
function isCaseBody(arg: ts.Expression, index: number): boolean {
  const byName = index > 0 && ts.isIdentifier(arg) && arg.text !== 'undefined';
  return byName || ts.isArrowFunction(arg) || ts.isFunctionExpression(arg);
}

/**
 * Indica si un nodo es un caso de prueba: una llamada con un callback, escrito en la llamada o pasado por nombre,
 * cuya cadena empieza en una API de Vitest que no es de agrupación («it(…, fn)», «test.each(rows)(…, fn)»).
 *
 * @param node - Nodo del árbol del archivo de prueba, de cualquier tipo.
 * @param apis - Nombres locales de las APIs de prueba del archivo (ver `codeContextOf`).
 * @returns `true` si el nodo es esa llamada con un callback como argumento (ver `isCaseBody`).
 */
export function isTestCase(node: ts.Node, apis: ReadonlySet<string>): boolean {
  if (!ts.isCallExpression(node)) {
    return false;
  }
  const root = rootIdentifier(node.expression);
  const api = root !== undefined && apis.has(root) && !NOT_CASES.has(root);
  return api && node.arguments.some(isCaseBody);
}

/**
 * Especificador de un import de valor del nodo: `import … from 'x'` o `import 'x'`, `export … from 'x'` o
 * `import('x')`. Un `import type` o `export type` de toda la declaración no carga el módulo y no cuenta; un import con
 * especificadores `type` sueltos sí, por simplicidad.
 *
 * @param node - Nodo del árbol del archivo de prueba, de cualquier tipo.
 * @returns El texto del especificador, o `undefined` si el nodo no es un import de valor con un literal.
 */
export function valueImportOf(node: ts.Node): string | undefined {
  let specifier: ts.Expression | undefined;
  if (ts.isImportDeclaration(node) && node.importClause?.phaseModifier !== ts.SyntaxKind.TypeKeyword) {
    specifier = node.moduleSpecifier;
  } else if (ts.isExportDeclaration(node) && !node.isTypeOnly) {
    specifier = node.moduleSpecifier;
  } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
    specifier = node.arguments[0];
  }
  return specifier !== undefined && ts.isStringLiteralLike(specifier) ? specifier.text : undefined;
}
