// Reglas sobre el árbol sintáctico de TS o JS: salida por consola a stdout y pruebas enfocadas o salteadas. Se leen
// los accesos a propiedades como los ve el compilador, así que valen igual con punto, con «?.», con corchetes y un
// string («console['log']»), con saltos de línea o comentarios en el medio. Toda mención de `console` es violación
// salvo que sea el objeto directo de un método que no escribe en stdout: así un alias («const out = console»), una
// desestructuración o un `console` tomado de `globalThis` no pasan. Los modificadores de prueba solo cuentan sobre una
// API de Vitest (it, test, describe, suite, bench o su alias importado de 'vitest'): `plan.skip.has(t)` es dominio.
import ts from 'typescript';

import type { RuleId } from './rules.ts';

// Métodos de console que en Node 24 escriben en stderr: los únicos que se pueden nombrar. Cualquier otra mención de
// console (otro método, un índice que no se puede leer, el objeto suelto) cuenta como salida a stdout.
const STDERR_METHODS: ReadonlySet<string> = new Set(['error', 'warn', 'trace', 'assert']);

// Modificadores de Vitest que enfocan, saltean o dejan pendiente una prueba.
const FOCUS_MEMBERS: ReadonlySet<string> = new Set(['only', 'skip', 'skipIf', 'runIf', 'todo']);
// APIs de prueba de Vitest: el modificador solo cuenta si la cadena empieza en una de ellas o en su alias importado.
const TEST_APIS: ReadonlySet<string> = new Set(['it', 'test', 'describe', 'suite', 'bench']);
const VITEST_MODULE = 'vitest';

type MemberAccess = ts.PropertyAccessExpression | ts.ElementAccessExpression;

/** Lo que las reglas de código necesitan saber del archivo entero. */
export interface CodeContext {
  /** Nombres locales que apuntan a una API de prueba de Vitest (los de siempre más los alias importados). */
  readonly testApis: ReadonlySet<string>;
}

/**
 * Quita los paréntesis que envuelven una expresión, sin tocar lo que hay adentro.
 *
 * @param node - Expresión, con o sin paréntesis alrededor.
 * @returns La primera expresión que no es un paréntesis. Nunca es `undefined`.
 *
 * Por qué: «(console).log» y «console.log» son el mismo acceso; sin esto la regla dejaría pasar el primero.
 */
function withoutParentheses(node: ts.Expression): ts.Expression {
  let current = node;
  while (ts.isParenthesizedExpression(current)) {
    current = current.expression;
  }
  return current;
}

const CONSOLE = 'console';
// Nombres del objeto global en Node y en el navegador.
const GLOBAL_OBJECTS: ReadonlySet<string> = new Set(['globalThis', 'window', 'self', 'global']);

/**
 * Devuelve el nombre del miembro que lee un acceso con punto o con corchetes.
 *
 * @param access - Acceso a propiedad («a.b») o a índice («a['b']»).
 * @returns El nombre, o `undefined` si el índice es una expresión que no es un literal de texto. Sin
 * ejecutar el código no se conoce ese valor, por eso accessRule lo trata de forma conservadora.
 */
function memberName(access: MemberAccess): string | undefined {
  if (ts.isPropertyAccessExpression(access)) {
    return access.name.text;
  }
  const argument = withoutParentheses(access.argumentExpression);
  return ts.isStringLiteralLike(argument) ? argument.text : undefined;
}

// Nodos que envuelven una expresión sin cambiar a qué apunta: «(console)», «console as Console», «console!».
const TRANSPARENT: ReadonlySet<ts.SyntaxKind> = new Set([
  ts.SyntaxKind.ParenthesizedExpression,
  ts.SyntaxKind.AsExpression,
  ts.SyntaxKind.SatisfiesExpression,
  ts.SyntaxKind.NonNullExpression,
  ts.SyntaxKind.TypeAssertionExpression,
]);

// Indica si el identificador es la clave de un objeto o el nombre de un miembro («a.console», «{ console: 1 }»).
function isMemberName(node: ts.Identifier): boolean {
  const parent = node.parent;
  if (ts.isQualifiedName(parent)) {
    return parent.right === node;
  }
  const owner =
    ts.isPropertyAccessExpression(parent) ||
    ts.isPropertyAssignment(parent) ||
    ts.isClassElement(parent) ||
    ts.isTypeElement(parent) ||
    ts.isEnumMember(parent);
  return owner && parent.name === node;
}

/**
 * Indica si una expresión apunta a `console`, directo o como propiedad de otro objeto («globalThis.console»).
 *
 * @param node - Expresión a evaluar.
 * @returns `true` si la expresión es `console`.
 */
function isConsole(node: ts.Node): boolean {
  if (ts.isIdentifier(node)) {
    // Conservador: también cuenta una variable local que se llame console, que de todos modos tapa la global.
    return node.text === CONSOLE && !isMemberName(node);
  }
  if (!ts.isPropertyAccessExpression(node) && !ts.isElementAccessExpression(node)) {
    return false;
  }
  // `console` como propiedad solo es la global si se toma del objeto global («globalThis['console']»); `opts.console`
  // es un dato. Un alias del objeto global («const g = globalThis») no se sigue.
  const base = withoutParentheses(node.expression);
  return memberName(node) === CONSOLE && ts.isIdentifier(base) && GLOBAL_OBJECTS.has(base.text);
}

// Indica si una mención de console es el objeto directo de un método de stderr («console.error», «(console).warn»).
function readsStderrMethod(reference: ts.Node): boolean {
  let outer = reference;
  while (TRANSPARENT.has(outer.parent.kind)) {
    outer = outer.parent;
  }
  const parent = outer.parent;
  if (!ts.isPropertyAccessExpression(parent) && !ts.isElementAccessExpression(parent)) {
    return false;
  }
  const name = parent.expression === outer ? memberName(parent) : undefined;
  return name !== undefined && STDERR_METHODS.has(name);
}

/**
 * Encuentra el identificador inicial de una cadena de accesos y llamadas («describe.skip.each» → `describe`).
 *
 * @param node - Expresión de la cadena.
 * @returns El nombre del identificador inicial, o `undefined` si la cadena no empieza en uno (por ejemplo,
 * `this` o un literal). Complejidad: O(k), k = largo de la cadena.
 */
function rootIdentifier(node: ts.Expression): string | undefined {
  let current = withoutParentheses(node);
  while (
    ts.isPropertyAccessExpression(current) ||
    ts.isElementAccessExpression(current) ||
    ts.isCallExpression(current)
  ) {
    current = withoutParentheses(current.expression);
  }
  return ts.isIdentifier(current) ? current.text : undefined;
}

/**
 * Decide si un acceso a propiedad o a índice rompe una regla de check:forbidden.
 *
 * @param access - Acceso a revisar.
 * @returns La regla rota (`console-log` o `focused-or-skipped-test`), o `undefined` si el acceso es válido.
 *
 * Por qué: sobre `console` se marca todo método de stdout y también un índice ilegible, para que
 * `console[x]` no pase. Sobre el resto, solo los modificadores de Vitest, y solo si se usan o si su base
 * es una API de prueba.
 */
function accessRule(access: MemberAccess, context: CodeContext): RuleId | undefined {
  const name = memberName(access);
  if (name === undefined || !FOCUS_MEMBERS.has(name)) {
    return undefined;
  }
  const root = rootIdentifier(access.expression);
  return root !== undefined && context.testApis.has(root) ? 'focused-or-skipped-test' : undefined;
}

// Agrega a `apis` los nombres locales que una importación de 'vitest' le da a sus APIs de prueba
// («import { it as spec }» → spec; «import * as v» → v, porque v.it.skip empieza en v).
function addVitestAliases(statement: ts.ImportDeclaration, apis: Set<string>): void {
  const bindings = statement.importClause?.namedBindings;
  if (bindings === undefined) {
    return;
  }
  if (ts.isNamespaceImport(bindings)) {
    apis.add(bindings.name.text);
    return;
  }
  for (const element of bindings.elements) {
    if (TEST_APIS.has((element.propertyName ?? element.name).text)) {
      apis.add(element.name.text);
    }
  }
}

// Contexto de las reglas de código de un archivo: los nombres locales de las APIs de prueba de Vitest (los de siempre
// más los alias que importa de 'vitest').
// Complejidad: O(s + i); s = sentencias de primer nivel, i = nombres importados de 'vitest'.
export function codeContextOf(file: ts.SourceFile): CodeContext {
  const apis = new Set(TEST_APIS);
  for (const statement of file.statements) {
    const fromVitest =
      ts.isImportDeclaration(statement) &&
      ts.isStringLiteral(statement.moduleSpecifier) &&
      statement.moduleSpecifier.text === VITEST_MODULE;
    if (fromVitest) {
      addVitestAliases(statement, apis);
    }
  }
  return { testApis: apis };
}

/**
 * Devuelve la regla que rompe un nodo del árbol de TS o JS.
 *
 * @param node - Nodo del árbol. Debe venir de un `SourceFile` con `parent` armado (`setParentNodes`), porque
 * las reglas suben por el árbol.
 * @returns La regla rota, o `undefined` si el nodo está bien. Comentarios y strings no entran acá: los revisa
 * script-scan.ts.
 *
 * Complejidad: O(1) por nodo, salvo la cadena de accesos de rootIdentifier (O(k), k = su largo).
 */
export function codeRule(node: ts.Node, context: CodeContext): RuleId | undefined {
  if (isConsole(node)) {
    return readsStderrMethod(node) ? undefined : 'console-log';
  }
  if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
    return accessRule(node, context);
  }
  return undefined;
}
