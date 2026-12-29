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

// La expresión sin los paréntesis que la envuelven: «(console).log» es «console.log».
function withoutParentheses(node: ts.Expression): ts.Expression {
  let current = node;
  while (ts.isParenthesizedExpression(current)) {
    current = current.expression;
  }
  return current;
}

const CONSOLE = 'console';

// Nombre del miembro accedido; undefined si es un índice calculado que no se conoce sin ejecutar.
function memberName(access: MemberAccess): string | undefined {
  if (ts.isPropertyAccessExpression(access)) {
    return access.name.text;
  }
  const argument = withoutParentheses(access.argumentExpression);
  return ts.isStringLiteralLike(argument) ? argument.text : undefined;
}

// `console` o `<algo>.console` («globalThis.console»).
function isConsole(node: ts.Expression): boolean {
  const target = withoutParentheses(node);
  if (ts.isIdentifier(target)) {
    return target.text === CONSOLE;
  }
  return ts.isPropertyAccessExpression(target) && target.name.text === CONSOLE;
}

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

// El acceso se usa: se llama, se etiqueta un template o se accede a otro miembro sobre él («describe.skip.each»).
function isUsed(access: MemberAccess): boolean {
  const parent = access.parent;
  if (ts.isCallExpression(parent) || ts.isPropertyAccessExpression(parent) || ts.isElementAccessExpression(parent)) {
    return parent.expression === access;
  }
  return ts.isTaggedTemplateExpression(parent) && parent.tag === access;
}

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

// «const { log } = console»: saca el método y lo usa sin escribir el acceso.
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

// Regla que rompe un nodo del árbol, o undefined. Necesita el árbol con `parent` (createSourceFile con
// setParentNodes). Complejidad: O(1) por nodo (salvo la cadena de accesos de rootIdentifier, que es la del nodo).
export function codeRule(node: ts.Node): RuleId | undefined {
  if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
    return accessRule(node);
  }
  if (ts.isVariableDeclaration(node) && destructuresConsole(node)) {
    return 'console-log';
  }
  return undefined;
}
