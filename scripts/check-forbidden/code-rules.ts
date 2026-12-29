// Reglas sobre el árbol sintáctico de TS o JS: salida por consola a stdout y pruebas enfocadas o salteadas. Se leen
// los accesos a propiedades como los ve el compilador, así que valen igual con punto, con «?.», con corchetes y un
// string («console['log']»), con saltos de línea o comentarios en el medio.
import ts from 'typescript';

import type { RuleId } from './rules.ts';

// Métodos de console que escriben en stdout en Node 24 (los demás van a stderr).
const STDOUT_METHODS: ReadonlySet<string> = new Set([
  'log',
  'info',
  'debug',
  'dir',
  'dirxml',
  'table',
  'group',
  'groupCollapsed',
  'count',
  'timeLog',
  'timeEnd',
]);

// Modificadores de Vitest que enfocan, saltean o dejan pendiente una prueba.
const FOCUS_MEMBERS: ReadonlySet<string> = new Set(['only', 'skip', 'skipIf', 'runIf', 'todo']);
// APIs de prueba de Vitest: con ellas el modificador cuenta aunque no se llame en el mismo lugar.
const TEST_APIS: ReadonlySet<string> = new Set(['it', 'test', 'describe', 'suite', 'bench']);

type MemberAccess = ts.PropertyAccessExpression | ts.ElementAccessExpression;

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

/**
 * Indica si una expresión apunta a `console`, directo o como propiedad de otro objeto («globalThis.console»).
 *
 * @param node - Expresión a evaluar.
 * @returns `true` si la expresión es `console`.
 */
function isConsole(node: ts.Expression): boolean {
  const target = withoutParentheses(node);
  if (ts.isIdentifier(target)) {
    return target.text === CONSOLE;
  }
  return ts.isPropertyAccessExpression(target) && target.name.text === CONSOLE;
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
 * Indica si el acceso se usa como base de una llamada, de otro acceso o de un template etiquetado.
 *
 * @param access - Acceso a propiedad o a índice.
 * @returns `true` si el acceso se llama o se encadena («it.only(...)», «describe.skip.each»).
 *
 * Por qué: el modificador enfoca o saltea solo cuando se usa; un acceso suelto no cambia la ejecución.
 */
function isUsed(access: MemberAccess): boolean {
  const parent = access.parent;
  if (ts.isCallExpression(parent) || ts.isPropertyAccessExpression(parent) || ts.isElementAccessExpression(parent)) {
    return parent.expression === access;
  }
  return ts.isTaggedTemplateExpression(parent) && parent.tag === access;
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
function accessRule(access: MemberAccess): RuleId | undefined {
  const name = memberName(access);
  if (isConsole(access.expression)) {
    return name === undefined || STDOUT_METHODS.has(name) ? 'console-log' : undefined;
  }
  if (name === undefined || !FOCUS_MEMBERS.has(name)) {
    return undefined;
  }
  const root = rootIdentifier(access.expression);
  return isUsed(access) || (root !== undefined && TEST_APIS.has(root)) ? 'focused-or-skipped-test' : undefined;
}

/**
 * Indica si una declaración saca de `console` un método que escribe en stdout («const { log } = console»).
 *
 * @param declaration - Declaración de variable a revisar.
 * @returns `true` si desestructura un método de stdout o un nombre que no se puede leer.
 *
 * Por qué: la desestructuración no tiene punto ni corchetes, así que accessRule no la ve.
 */
function destructuresConsole(declaration: ts.VariableDeclaration): boolean {
  const initializer = declaration.initializer;
  if (initializer === undefined || !ts.isObjectBindingPattern(declaration.name) || !isConsole(initializer)) {
    return false;
  }
  return declaration.name.elements.some((element) => {
    const property = element.propertyName ?? element.name;
    return !ts.isIdentifier(property) || STDOUT_METHODS.has(property.text);
  });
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
export function codeRule(node: ts.Node): RuleId | undefined {
  if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
    return accessRule(node);
  }
  if (ts.isVariableDeclaration(node) && destructuresConsole(node)) {
    return 'console-log';
  }
  return undefined;
}
