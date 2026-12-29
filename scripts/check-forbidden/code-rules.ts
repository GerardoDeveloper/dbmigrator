// Reglas sobre el árbol sintáctico de TS o JS: salida por consola a stdout y pruebas enfocadas o salteadas. Se leen
// los accesos a propiedades como los ve el compilador, así que valen igual con punto, con «?.», con corchetes y un
// string («console['log']»), con saltos de línea o comentarios en el medio. Toda mención de `console` es violación
// salvo que sea el objeto directo de un método que no escribe en stdout, el receptor que se le fija a ese método
// («console.error.bind(console)») o un «typeof console» en un tipo: así un alias («const out = console»), una
// desestructuración o un `console` tomado de `globalThis` no pasan. Los modificadores de prueba solo cuentan sobre una
// API de Vitest (ver test-apis.ts): `plan.skip.has(t)` es dominio.
import ts from 'typescript';

import type { RuleId } from './rules.ts';
import type { CodeContext } from './test-apis.ts';

// Métodos de console que en Node 24 escriben en stderr: los únicos que se pueden nombrar. Cualquier otra mención de
// console (otro método, un índice que no se puede leer, el objeto suelto) cuenta como salida a stdout.
const STDERR_METHODS: ReadonlySet<string> = new Set(['error', 'warn', 'trace', 'assert']);

// Modificadores de Vitest que enfocan, saltean o dejan pendiente una prueba.
const FOCUS_MEMBERS: ReadonlySet<string> = new Set(['only', 'skip', 'skipIf', 'runIf', 'todo']);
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
// Nombres del objeto global en Node y en el navegador.
const GLOBAL_OBJECTS: ReadonlySet<string> = new Set(['globalThis', 'window', 'self', 'global']);

/**
 * Devuelve el nombre del miembro que lee un acceso con punto o con corchetes.
 *
 * @param access - Acceso a propiedad («a.b») o a índice («a['b']»).
 * @returns El nombre, o `undefined` si el índice no es un literal de texto («a[x]»). Sin ejecutar el código no
 * se sabe qué vale ese índice.
 *
 * Por qué: sin el nombre no se puede decidir si el acceso lee un método de stderr o uno de stdout. Por eso
 * readsStderrMethod no lo toma como stderr, y `console[x]` queda marcado como salida a stdout.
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

/**
 * Indica si un identificador nombra un miembro o una clave, y no una referencia a una variable.
 *
 * @param node - Identificador a evaluar. Debe tener `parent` armado.
 * @returns `true` si es el nombre de una propiedad, de un método, de un miembro de clase, de tipo o de enum, o la
 * parte derecha de un nombre calificado. `false` si es una referencia.
 *
 * Por qué: «a.console» y «{ console: 1 }» son datos, no la consola global. Si se contaran, la regla de consola
 * marcaría objetos que no escriben nada.
 */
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
 * Indica si un nodo es una mención de la consola global: el identificador `console` o su acceso desde el objeto
 * global («globalThis.console», «window['console']»).
 *
 * @param node - Nodo a evaluar. Puede ser cualquiera: los identificadores sueltos (las hojas) también cuentan.
 * @returns `true` si el nodo es una referencia a `console`. `false` para un nombre de miembro («a.console»), para
 * una propiedad de un objeto que no es global («opts.console») y para un acceso desde un alias del objeto global
 * («const g = globalThis», después «g.console»), que no se sigue.
 *
 * Por qué: el identificador cuenta aunque una variable local lo tape. La regla prefiere un falso positivo a dejar
 * pasar una salida real. Las propiedades solo cuentan sobre el objeto global, para no marcar datos del usuario.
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

/**
 * Indica si una mención de `console` es el objeto directo de un método que escribe en stderr.
 *
 * @param reference - Mención de `console`. Se suben los envoltorios que no cambian el objeto: paréntesis, `as`,
 * `satisfies`, `!` y las aserciones de tipo.
 * @returns `true` solo para `error`, `warn`, `trace` y `assert`. `console.log` da `false`, y también un índice que
 * no se puede leer.
 *
 * Efectos: ninguno. Complejidad: O(d); n = d, envoltorios sobre la mención.
 *
 * Por qué: en Node 24 esos cuatro métodos escriben en stderr, y el stdout es del protocolo (012 FR-005). Nombrar
 * uno de esos métodos no rompe la regla; cualquier otro uso sí.
 */
function readsStderrMethod(reference: ts.Node): boolean {
  const outer = outermostWrapper(reference);
  const parent = outer.parent;
  if (!ts.isPropertyAccessExpression(parent) && !ts.isElementAccessExpression(parent)) {
    return false;
  }
  const name = parent.expression === outer ? memberName(parent) : undefined;
  return name !== undefined && STDERR_METHODS.has(name);
}

/**
 * Sube desde una mención por los envoltorios que no cambian el objeto, hasta el nodo que lo usa.
 *
 * @param node - Mención o expresión desde la que se sube. Debe tener `parent` armado.
 * @returns El nodo más externo de la cadena de envoltorios transparentes. Si el padre directo no es un envoltorio,
 * devuelve el mismo nodo.
 *
 * Efectos: ninguno. Complejidad: O(d); n = d, envoltorios transparentes sobre el nodo.
 *
 * Por qué: en «(console as Console).error» el padre directo de `console` es el `as`, no el acceso. Sin subir por los
 * envoltorios, `readsStderrMethod` y `bindsStderrMethod` no verían qué método se le pide a la consola.
 */
function outermostWrapper(node: ts.Node): ts.Node {
  let outer = node;
  while (TRANSPARENT.has(outer.parent.kind)) {
    outer = outer.parent;
  }
  return outer;
}

/**
 * Indica si un nodo es un acceso a miembro, con punto («a.b») o con corchetes («a['b']»).
 *
 * @param node - Nodo a evaluar.
 * @returns `true` para un acceso con punto y para un acceso con corchetes. Es además una guarda de tipo: después de
 * un `true`, el nodo tiene `expression` y se puede leer su nombre con `memberName`.
 *
 * Por qué: las dos formas leen un miembro y `memberName` las trata igual. Con una sola guarda, el llamador no repite
 * las dos comprobaciones.
 * Complejidad: O(1).
 */
const isMemberAccess = (node: ts.Node): node is MemberAccess =>
  ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node);

// Métodos de Function que fijan el receptor: «console.error.bind(console)» solo le pasa a error su propio objeto.
const RECEIVER_BINDERS: ReadonlySet<string> = new Set(['bind', 'call', 'apply']);

/**
 * Indica si una mención de `console` es el receptor fijado a un método de stderr con bind, call o apply.
 *
 * @param reference - Mención de `console`. Se suben los envoltorios con `outermostWrapper`.
 * @returns `true` solo si la mención es el primer argumento de una llamada a `bind`, `call` o `apply` cuyo objeto es
 * `console.error`, `console.warn`, `console.trace` o `console.assert`, con `console` global. `false` en cualquier otro
 * caso, también si `console` va en otro argumento.
 *
 * Efectos: ninguno. Complejidad: O(d); n = d, envoltorios sobre la mención.
 *
 * Por qué: «console.error.bind(console)» le pasa a `error` su propio objeto y no escribe nada distinto. Sin esta
 * excepción, la regla marcaría ese receptor. Solo el primer argumento cuenta: en «console.error.bind(globalThis,
 * console)», el `console` del medio es un dato.
 */
function bindsStderrMethod(reference: ts.Node): boolean {
  const outer = outermostWrapper(reference);
  const call = outer.parent;
  // Solo el primer argumento es el receptor: en «console.error.bind(globalThis, console)», console es un dato.
  if (!ts.isCallExpression(call) || !ts.isExpression(outer) || call.arguments[0] !== outer) {
    return false;
  }
  const binder = withoutParentheses(call.expression);
  if (!isMemberAccess(binder) || !RECEIVER_BINDERS.has(memberName(binder) ?? '')) {
    return false;
  }
  const method = withoutParentheses(binder.expression);
  if (!isMemberAccess(method)) {
    return false;
  }
  const name = memberName(method);
  return name !== undefined && STDERR_METHODS.has(name) && isConsole(withoutParentheses(method.expression));
}

/**
 * Indica si una mención de `console` está dentro de un tipo `typeof`, como «typeof console» o «typeof console.log».
 *
 * @param reference - Identificador de la mención. Se suben los nombres calificados que lo contienen.
 * @returns `true` si el nombre, con sus partes calificadas, es el operando de un `typeof` en un tipo. `false` para
 * una referencia en código que se ejecuta.
 *
 * Efectos: ninguno. Complejidad: O(q); n = q, niveles de nombre calificado sobre la mención.
 *
 * Por qué: `typeof console` en un tipo solo existe al compilar. No se ejecuta, así que no escribe en stdout.
 */
function inTypeQuery(reference: ts.Node): boolean {
  let outer = reference;
  while (ts.isQualifiedName(outer.parent)) {
    outer = outer.parent;
  }
  return ts.isTypeQueryNode(outer.parent);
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
 * Decide si un acceso a propiedad o a índice usa un modificador de Vitest que enfoca, saltea o deja pendiente.
 *
 * @param access - Acceso a revisar («it.skip», «describe["only"]»…).
 * @param context - Nombres de las APIs de prueba del archivo (ver `codeContextOf`).
 * @returns `focused-or-skipped-test` si el modificador es `only`, `skip`, `skipIf`, `runIf` o `todo` y la cadena
 * empieza en una API de prueba; `undefined` en cualquier otro caso.
 *
 * Por qué: `plan.skip.has(t)` es dominio y no una prueba salteada. La regla solo mira la API de Vitest, para no
 * marcar objetos propios que se llamen igual. La salida a consola no entra acá: la marca `codeRule`.
 * Complejidad: O(k); n = k, largo de la cadena de accesos (rootIdentifier).
 */
function accessRule(access: MemberAccess, context: CodeContext): RuleId | undefined {
  const name = memberName(access);
  if (name === undefined || !FOCUS_MEMBERS.has(name)) {
    return undefined;
  }
  const root = rootIdentifier(access.expression);
  return root !== undefined && context.testApis.has(root) ? 'focused-or-skipped-test' : undefined;
}

/**
 * Devuelve la regla que rompe un nodo del árbol de TS o JS: salida a consola o modificador de prueba.
 *
 * @param node - Nodo del árbol, hoja o no. Debe venir de un `SourceFile` con `parent` armado (`setParentNodes`),
 * porque las reglas suben por el árbol.
 * @param context - Nombres de las APIs de prueba del archivo (ver `codeContextOf`).
 * @returns `console-log` si el nodo menciona `console` y no es el objeto directo de un método de stderr;
 * `focused-or-skipped-test` si es un acceso con un modificador de Vitest; `undefined` si el nodo está bien.
 * Comentarios y strings no entran acá: los revisa script-scan.ts.
 *
 * Por qué: se mira toda mención de `console`, también una hoja suelta, para que un alias («const out = console»),
 * una desestructuración o un acceso desde el objeto global no pasen. Solo se permite nombrar stderr.
 * Complejidad: O(1) por nodo, salvo la cadena de accesos de rootIdentifier; n = largo de esa cadena.
 */
export function codeRule(node: ts.Node, context: CodeContext): RuleId | undefined {
  if (isConsole(node)) {
    // Solo escriben en stderr: el objeto de un método de stderr, el receptor que se le fija con bind, call o apply, y un
    // «typeof console» en un tipo, que no existe al ejecutar.
    const allowed = readsStderrMethod(node) || bindsStderrMethod(node) || inTypeQuery(node);
    return allowed ? undefined : 'console-log';
  }
  if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
    return accessRule(node, context);
  }
  return undefined;
}
