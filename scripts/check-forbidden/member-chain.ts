// Lectura de cadenas de accesos y llamadas («describe.skip.each», «test.extend({})»), compartida por las reglas de
// código (code-rules.ts) y por la búsqueda de APIs de prueba (test-apis.ts).
import ts from 'typescript';

/**
 * Acceso a un miembro de un objeto, con punto («a.b») o con corchetes («a['b']»).
 *
 * Por qué: las dos formas leen el mismo miembro. Con una sola unión, `memberName` y las reglas las tratan igual.
 */
export type MemberAccess = ts.PropertyAccessExpression | ts.ElementAccessExpression;

/**
 * Quita los paréntesis que envuelven una expresión, sin tocar lo que hay adentro.
 *
 * @param node - Expresión, con o sin paréntesis alrededor.
 * @returns La primera expresión que no es un paréntesis. Nunca es `undefined`.
 *
 * Efectos: ninguno. Complejidad: O(p); n = p, paréntesis que envuelven la expresión.
 *
 * Por qué: «(console).log» y «console.log» son el mismo acceso; sin esto la regla dejaría pasar el primero.
 */
export function withoutParentheses(node: ts.Expression): ts.Expression {
  let current = node;
  while (ts.isParenthesizedExpression(current)) {
    current = current.expression;
  }
  return current;
}

/**
 * Devuelve el nombre del miembro que lee un acceso con punto o con corchetes.
 *
 * @param access - Acceso a propiedad («a.b») o a índice («a['b']»).
 * @returns El nombre, o `undefined` si el índice no es un literal de texto («a[x]»). Sin ejecutar el código no
 * se sabe qué vale ese índice.
 *
 * Efectos: ninguno. Complejidad: O(p); n = p, paréntesis alrededor del índice.
 *
 * Por qué: sin el nombre no se puede decidir si el acceso lee un método de stderr o uno de stdout. Por eso
 * readsStderrMethod no lo toma como stderr, y `console[x]` queda marcado como salida a stdout.
 */
export function memberName(access: MemberAccess): string | undefined {
  if (ts.isPropertyAccessExpression(access)) {
    return access.name.text;
  }
  const argument = withoutParentheses(access.argumentExpression);
  return ts.isStringLiteralLike(argument) ? argument.text : undefined;
}

/**
 * Encuentra el identificador inicial de una cadena de accesos y llamadas («describe.skip.each» → `describe`).
 *
 * @param node - Expresión de la cadena.
 * @returns El nombre del identificador inicial, o `undefined` si la cadena no empieza en uno (por ejemplo,
 * `this` o un literal). Efectos: ninguno. Complejidad: O(k); n = k, largo de la cadena.
 */
export function rootIdentifier(node: ts.Expression): string | undefined {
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
 * Indica si alguno de los accesos de una cadena lee un miembro de `names` («test.each(rows)» con «each»).
 *
 * @param node - Expresión de la cadena. Los paréntesis que la envuelven no cambian el resultado.
 * @param names - Nombres de miembro que se buscan, por ejemplo las variantes por filas.
 * @returns `true` si algún acceso con punto o con corchetes lee uno de los nombres. Las llamadas no cuentan como
 * miembro: en «test.each(rows)» el miembro es el acceso «each», no la llamada.
 *
 * Efectos: ninguno.
 *
 * Por qué: el callback de «test.each(rows)(…)» recibe la fila de datos, no el contexto de la prueba. Sin esta
 * búsqueda, `callbackOf` tomaría la fila como contexto.
 * Complejidad: O(k); n = k, largo de la cadena.
 */
export function chainReads(node: ts.Expression, names: ReadonlySet<string>): boolean {
  let current = withoutParentheses(node);
  while (
    ts.isPropertyAccessExpression(current) ||
    ts.isElementAccessExpression(current) ||
    ts.isCallExpression(current)
  ) {
    if (!ts.isCallExpression(current) && names.has(memberName(current) ?? '')) {
      return true;
    }
    current = withoutParentheses(current.expression);
  }
  return false;
}
