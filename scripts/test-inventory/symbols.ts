// Símbolos del inventario sobre los nodos del compilador de TypeScript (el `ts` que trae ts-morph, para que los
// SyntaxKind coincidan). Se trabaja con los nodos del compilador y no con las clases de ts-morph porque esas clases
// se arman con mixins y typescript-eslint no las acepta donde se espera un Node.
import { ts, type SourceFile } from 'ts-morph';

import { toPosixPath } from '../tooling/files.ts';

/**
 * Un símbolo del inventario: su id estable y dónde se declara.
 */
export interface InventorySymbol {
  /** Identificador estable, «ruta#nombre», «ruta#Clase.miembro» o «ruta#default». */
  readonly id: string;
  /** Ruta y línea de la declaración, «ruta:línea». */
  readonly location: string;
}

/** Expresión que envuelve un valor sin cambiarlo. */
type Wrapper = ts.ParenthesizedExpression | ts.AsExpression | ts.SatisfiesExpression | ts.TypeAssertion;

/**
 * Indica si un nodo es una expresión envolvente.
 *
 * @param node - Nodo a revisar.
 * @returns `true` para «(x)», «x as T», «x satisfies T» y `<T>x`.
 */
function isWrapper(node: ts.Node): node is Wrapper {
  return (
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isSatisfiesExpression(node) ||
    ts.isTypeAssertionExpression(node)
  );
}

/**
 * Quita las expresiones envolventes de un valor.
 *
 * @param node - Valor a desenvolver. `undefined` se devuelve tal cual.
 * @returns El nodo interno, sin paréntesis ni aserciones de tipo.
 *
 * Por qué: «export const f = (fn as T)» declara la misma función que «export const f = fn».
 */
function unwrap(node: ts.Node | undefined): ts.Node | undefined {
  let current = node;
  while (current !== undefined && isWrapper(current)) {
    current = current.expression;
  }
  return current;
}

/**
 * Indica si un valor es una función escrita en el lugar (flecha o expresión `function`).
 *
 * @param node - Valor a revisar.
 * @returns `true` si es una función literal.
 */
const isFunctionValue = (node: ts.Node | undefined): boolean =>
  node !== undefined && (ts.isArrowFunction(node) || ts.isFunctionExpression(node));

/**
 * Toma el texto de un nombre si es un identificador o un literal.
 *
 * @param name - Nodo del nombre.
 * @returns El texto, o `undefined` para nombres calculados.
 */
function textOfName(name: ts.Node | undefined): string | undefined {
  const named =
    name !== undefined &&
    (ts.isIdentifier(name) || ts.isPrivateIdentifier(name) || ts.isStringLiteral(name) || ts.isNumericLiteral(name));
  return named ? name.text : undefined;
}

/**
 * Encuentra el nombre del dueño de un objeto literal.
 *
 * @param object - Objeto literal.
 * @returns La variable que lo guarda, «default» si es la exportación por defecto, o `undefined`.
 */
function objectOwner(object: ts.ObjectLiteralExpression): string | undefined {
  let current: ts.Node = object.parent;
  while (isWrapper(current)) {
    current = current.parent;
  }
  if (ts.isVariableDeclaration(current)) {
    return textOfName(current.name);
  }
  return ts.isExportAssignment(current) ? 'default' : undefined;
}

/** Miembro de clase u objeto literal que puede tener comportamiento. */
type Member =
  | ts.MethodDeclaration
  | ts.GetAccessorDeclaration
  | ts.SetAccessorDeclaration
  | ts.PropertyDeclaration
  | ts.PropertyAssignment;

/**
 * Indica si un nodo es un miembro de clase u objeto.
 *
 * @param node - Nodo a revisar.
 * @returns `true` para método, accesor, propiedad de clase y asignación de propiedad.
 */
function isMember(node: ts.Node): node is Member {
  return (
    ts.isMethodDeclaration(node) ||
    ts.isGetAccessorDeclaration(node) ||
    ts.isSetAccessorDeclaration(node) ||
    ts.isPropertyDeclaration(node) ||
    ts.isPropertyAssignment(node)
  );
}

/**
 * Arma el nombre de un miembro con su dueño.
 *
 * @param member - Miembro a nombrar.
 * @returns «Clase.miembro» o «objeto.miembro»; `undefined` si el dueño o el nombre no se pueden leer.
 */
function memberName(member: Member): string | undefined {
  const parent = member.parent;
  let owner: string | undefined;
  if (ts.isClassDeclaration(parent)) {
    owner = parent.name?.text ?? 'default';
  } else if (ts.isObjectLiteralExpression(parent)) {
    owner = objectOwner(parent);
  }
  const name = textOfName(member.name);
  return owner === undefined || name === undefined ? undefined : `${owner}.${name}`;
}

/**
 * Calcula el nombre de una declaración exportada, sin el archivo.
 *
 * @param node - Declaración: función, variable, clase, asignación por defecto o miembro.
 * @returns El nombre (con dueño para miembros), «default» para la exportación por defecto, o `undefined`.
 */
function declarationName(node: ts.Node): string | undefined {
  if (ts.isExportAssignment(node) || (isFunctionValue(node) && ts.isExportAssignment(node.parent))) {
    return 'default';
  }
  if (ts.isFunctionDeclaration(node)) {
    return node.name?.text ?? 'default';
  }
  if (ts.isVariableDeclaration(node)) {
    return textOfName(node.name);
  }
  return isMember(node) ? memberName(node) : undefined;
}

/**
 * Arma el identificador estable de una declaración.
 *
 * @param root - Raíz del repositorio, para que la ruta sea relativa.
 * @param node - Declaración del compilador.
 * @returns «ruta#nombre», «ruta#Clase.miembro», «ruta#objeto.miembro» o «ruta#default»; `undefined` si la
 * declaración no tiene nombre estable.
 *
 * Por qué: el inventario, las referencias de las pruebas y la lista de excepciones deben usar el mismo id.
 */
export function declarationId(root: string, node: ts.Node): string | undefined {
  const name = declarationName(node);
  return name === undefined ? undefined : `${toPosixPath(root, node.getSourceFile().fileName)}#${name}`;
}

const HIDDEN = ts.ModifierFlags.Private | ts.ModifierFlags.Protected;

/**
 * Indica si un miembro es público.
 *
 * @param member - Miembro a revisar.
 * @returns `true` si no es `private` ni `protected` y su nombre no es privado de ECMAScript (#).
 *
 * Por qué: los #privados no llevan modificador; se reconocen por su nombre.
 */
const isPublic = (member: Member): boolean =>
  (ts.getCombinedModifierFlags(member) & HIDDEN) === 0 && !ts.isPrivateIdentifier(member.name);

/**
 * Indica si un miembro tiene comportamiento que probar.
 *
 * @param member - Miembro a revisar.
 * @returns `true` para un método o accesor con cuerpo, o una propiedad cuyo valor es una función.
 *
 * Por qué: una propiedad con datos (sin función) no es una operación; no necesita prueba que la nombre.
 */
function hasBehaviour(member: Member): boolean {
  if (ts.isPropertyDeclaration(member) || ts.isPropertyAssignment(member)) {
    return isFunctionValue(unwrap(member.initializer));
  }
  return member.body !== undefined;
}

/**
 * Lista los miembros públicos con comportamiento de una clase.
 *
 * @param cls - Declaración de clase.
 * @returns Sus métodos, accesores y propiedades con función, sin los privados ni los protegidos.
 */
function classMembers(cls: ts.ClassDeclaration): ts.Node[] {
  return cls.members.filter((member) => isMember(member) && isPublic(member) && hasBehaviour(member));
}

/**
 * Lista los miembros con comportamiento de un objeto literal.
 *
 * @param object - Objeto literal exportado.
 * @returns Sus métodos y propiedades con función.
 */
function objectMembers(object: ts.ObjectLiteralExpression): ts.Node[] {
  return object.properties.filter((property) => isMember(property) && hasBehaviour(property));
}

/**
 * Decide qué nodos inventariar para el valor de una declaración.
 *
 * @param declaration - Declaración que contiene el valor.
 * @param value - Valor ya desenvuelto.
 * @returns La propia declaración si el valor es una función; sus miembros si es un objeto; vacío en otro caso.
 */
function valueNodes(declaration: ts.Node, value: ts.Node | undefined): ts.Node[] {
  if (isFunctionValue(value)) {
    return [declaration];
  }
  return value !== undefined && ts.isObjectLiteralExpression(value) ? objectMembers(value) : [];
}

/**
 * Devuelve los nodos que forman el inventario de una declaración exportada.
 *
 * @param declaration - Declaración exportada del archivo.
 * @returns Los nodos que cuentan como símbolo: la función en sí, sus miembros públicos o las declaraciones
 * sin cuerpo que no se inventarían.
 *
 * Por qué: una función sin cuerpo (solo tipo o abstracta) no tiene comportamiento para probar.
 */
function inventoriedNodes(declaration: ts.Node): ts.Node[] {
  if (ts.isFunctionDeclaration(declaration)) {
    return declaration.body === undefined ? [] : [declaration];
  }
  if (ts.isVariableDeclaration(declaration)) {
    return valueNodes(declaration, unwrap(declaration.initializer));
  }
  if (ts.isClassDeclaration(declaration)) {
    return classMembers(declaration);
  }
  // «export default <expresión>»: ts-morph entrega la expresión o la asignación según el caso.
  const value = unwrap(ts.isExportAssignment(declaration) ? declaration.expression : declaration);
  return value === undefined ? [] : valueNodes(value, value);
}

/**
 * Convierte un nodo en un símbolo del inventario, con su id y su línea.
 *
 * @param root - Raíz del repositorio.
 * @param node - Nodo a convertir.
 * @returns El símbolo, o `undefined` si el nodo no tiene id estable.
 */
function toSymbol(root: string, node: ts.Node): InventorySymbol | undefined {
  const id = declarationId(root, node);
  if (id === undefined) {
    return undefined;
  }
  const file = node.getSourceFile();
  const line = file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1;
  return { id, location: `${toPosixPath(root, file.fileName)}:${String(line)}` };
}

/**
 * Lista los símbolos inventariables que declara un archivo.
 *
 * @param root - Raíz del repositorio.
 * @param sourceFile - Archivo de `src/` ya cargado.
 * @returns Los símbolos del archivo. Las reexportaciones se descartan: se inventarían en su archivo original.
 */
function fileSymbols(root: string, sourceFile: SourceFile): InventorySymbol[] {
  const found: InventorySymbol[] = [];
  for (const declarations of sourceFile.getExportedDeclarations().values()) {
    // Las reexportaciones (index.ts) apuntan a declaraciones de otro archivo: se inventarían en su archivo.
    const own = declarations.filter((node) => node.getSourceFile() === sourceFile).map((node) => node.compilerNode);
    for (const node of own.flatMap(inventoriedNodes)) {
      const symbol = toSymbol(root, node);
      if (symbol !== undefined) {
        found.push(symbol);
      }
    }
  }
  return found;
}

/**
 * Reúne los símbolos inventariables de todos los archivos de `src/`, sin duplicados y ordenados por id.
 *
 * @param root - Raíz del repositorio.
 * @param sourceFiles - Archivos de `src/`.
 * @returns Un símbolo por id, ordenado. Si hay getter y setter con el mismo nombre, se queda con el primero.
 *
 * Complejidad: O(s log s), s = declaraciones exportadas y miembros de clase u objeto de los archivos de src/
 * (una pasada con un Map para quitar duplicados, como el getter y el setter de un mismo nombre, y el orden final).
 */
export function collectSymbols(root: string, sourceFiles: readonly SourceFile[]): InventorySymbol[] {
  const unique = new Map<string, InventorySymbol>();
  for (const sourceFile of sourceFiles) {
    for (const symbol of fileSymbols(root, sourceFile)) {
      unique.set(symbol.id, unique.get(symbol.id) ?? symbol);
    }
  }
  return [...unique.values()].sort((a, b) => a.id.localeCompare(b.id));
}
