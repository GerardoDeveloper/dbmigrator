// Objetos contenedores de módulo (015 T029, FR-037): un `const estado = { actual: 0 }` cuyas propiedades se reasignan
// en el mismo archivo es un `let` de módulo disfrazado. Este módulo junta, en una pasada por el árbol, los nombres cuyas
// propiedades se escriben («x.a = …», «x.a += …», «x[k]++», «delete x.a»). Es un control contra descuidos: compara
// nombres, sin resolver alcances, así que un parámetro local con el mismo nombre que un objeto de módulo también cuenta,
// y no ve una mutación hecha desde otro archivo o por un alias.
import ts from 'typescript';

const UPDATE_OPERATORS: ReadonlySet<ts.SyntaxKind> = new Set([
  ts.SyntaxKind.PlusPlusToken,
  ts.SyntaxKind.MinusMinusToken,
]);

/**
 * Devuelve el identificador raíz de una cadena de accesos («a.b[c].d» → `a`).
 *
 * @param target - Expresión que se escribe.
 * @returns El nombre de la raíz, o `undefined` si la expresión no es un acceso a una propiedad de un identificador.
 */
function accessRoot(target: ts.Expression): string | undefined {
  if (!ts.isPropertyAccessExpression(target) && !ts.isElementAccessExpression(target)) {
    return undefined;
  }
  let current: ts.Expression = target;
  while (
    ts.isPropertyAccessExpression(current) ||
    ts.isElementAccessExpression(current) ||
    ts.isParenthesizedExpression(current) ||
    ts.isNonNullExpression(current)
  ) {
    current = current.expression;
  }
  return ts.isIdentifier(current) ? current.text : undefined;
}

/**
 * Devuelve la expresión que un nodo escribe, si es una asignación, un `++`/`--` o un `delete`.
 *
 * @param node - Nodo del árbol.
 * @returns El destino escrito, o `undefined` si el nodo no escribe.
 */
function writtenTarget(node: ts.Node): ts.Expression | undefined {
  if (ts.isBinaryExpression(node)) {
    const kind = node.operatorToken.kind;
    const assigns = kind >= ts.SyntaxKind.FirstAssignment && kind <= ts.SyntaxKind.LastAssignment;
    return assigns ? node.left : undefined;
  }
  if (ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node)) {
    return UPDATE_OPERATORS.has(node.operator) ? node.operand : undefined;
  }
  return ts.isDeleteExpression(node) ? node.expression : undefined;
}

/**
 * Junta los nombres cuyas propiedades se escriben en un archivo.
 *
 * @param file - Archivo parseado.
 * @returns Los identificadores raíz de cada propiedad escrita.
 *
 * Complejidad: O(n); n = nodos del archivo (las cadenas de accesos de dos escrituras distintas no se solapan).
 * Memoria O(n) en el peor caso, por la pila del recorrido y el conjunto de nombres.
 */
export function mutatedHolders(file: ts.SourceFile): ReadonlySet<string> {
  const names = new Set<string>();
  const pending: ts.Node[] = [file];
  /**
   * Agrega un hijo a la pila del recorrido, para visitarlo después.
   *
   * @param child - Nodo hijo que entrega `ts.forEachChild`.
   *
   * Por qué: la pila es explícita, así un árbol profundo no agota la pila de llamadas. El valor devuelto es `undefined`,
   * así `ts.forEachChild` sigue con el resto de los hijos.
   */
  const push = (child: ts.Node): void => {
    pending.push(child);
  };
  for (let node = pending.pop(); node !== undefined; node = pending.pop()) {
    const target = writtenTarget(node);
    const root = target === undefined ? undefined : accessRoot(target);
    if (root !== undefined) {
      names.add(root);
    }
    ts.forEachChild(node, push);
  }
  return names;
}
