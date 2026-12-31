// Acceso de un Singleton clásico en TS (015 T029, FR-037): un `getInstance` estático o sin argumentos, sea función,
// método estático o método de instancia. Uno que recibe una clave («getInstance(id)» de un puerto de RDS) busca una
// instancia por clave y no es un Singleton, salvo que sea estático. Lo usa singleton-rules.ts.
import ts from 'typescript';

// Accesos de un Singleton clásico, en cualquier grafía.
const INSTANCE_ACCESSOR = /^get_?instance$/iu;

/**
 * Indica si un nodo tiene un modificador.
 *
 * @param node - Declaración a revisar.
 * @param kind - Modificador buscado (`static`, `readonly`, `declare`).
 * @returns `true` si el modificador está.
 */
export const hasModifier = (node: ts.Node, kind: ts.SyntaxKind): boolean =>
  ts.canHaveModifiers(node) && (ts.getModifiers(node)?.some((modifier) => modifier.kind === kind) ?? false);

/**
 * Lee el nombre declarado por una función, un método, un campo o una variable.
 *
 * @param node - Nodo del árbol.
 * @returns El nombre, o `undefined` si el nodo no declara un nombre legible.
 */
function declaredName(node: ts.Node): string | undefined {
  const named =
    ts.isFunctionDeclaration(node) ||
    ts.isMethodDeclaration(node) ||
    ts.isPropertyDeclaration(node) ||
    ts.isPropertyAssignment(node) ||
    ts.isGetAccessorDeclaration(node) ||
    ts.isVariableDeclaration(node);
  const name = named ? node.name : undefined;
  return name !== undefined && (ts.isIdentifier(name) || ts.isStringLiteral(name)) ? name.text : undefined;
}

/**
 * Devuelve la función que declara un nodo: la función o el método mismo, o la flecha o expresión de su valor inicial.
 *
 * @param node - Declaración con nombre.
 * @returns La función, o `undefined` si el nodo no declara una.
 */
function declaredFunction(node: ts.Node): ts.SignatureDeclaration | undefined {
  if (ts.isFunctionDeclaration(node) || ts.isMethodDeclaration(node) || ts.isGetAccessorDeclaration(node)) {
    return node;
  }
  const valued = ts.isVariableDeclaration(node) || ts.isPropertyAssignment(node) || ts.isPropertyDeclaration(node);
  const value = valued ? node.initializer : undefined;
  return value !== undefined && (ts.isArrowFunction(value) || ts.isFunctionExpression(value)) ? value : undefined;
}

/**
 * Indica si un nodo declara el acceso de un Singleton: un `getInstance` (en cualquier grafía) que es estático, que no
 * recibe parámetros o que no declara una función.
 *
 * @param node - Nodo del árbol.
 * @returns `true` para «static getInstance(…)», «getInstance()» de instancia sin parámetros, «function getInstance()»
 * o «`const getInstance = () => …`». `false` para una función de instancia que recibe argumentos («getInstance(id)» de un
 * puerto de RDS), que busca una instancia por clave y no es un Singleton.
 *
 * Por qué: un `static` cuenta aunque reciba parámetros, porque sigue siendo un acceso global. Un método de instancia sin
 * parámetros también cuenta, porque no depende de una clave.
 */
export function isInstanceAccessor(node: ts.Node): boolean {
  if (!INSTANCE_ACCESSOR.test(declaredName(node) ?? '')) {
    return false;
  }
  const fn = declaredFunction(node);
  return hasModifier(node, ts.SyntaxKind.StaticKeyword) || fn === undefined || fn.parameters.length === 0;
}
