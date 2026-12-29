// Símbolos del inventario sobre los nodos del compilador de TypeScript (el `ts` que trae ts-morph, para que los
// SyntaxKind coincidan). Se trabaja con los nodos del compilador y no con las clases de ts-morph porque esas clases
// se arman con mixins y typescript-eslint no las acepta donde se espera un Node.
import { ts, type SourceFile } from 'ts-morph';

import { toPosixPath } from '../tooling/files.ts';

export interface InventorySymbol {
  readonly id: string;
  readonly location: string;
}

type Wrapper = ts.ParenthesizedExpression | ts.AsExpression | ts.SatisfiesExpression | ts.TypeAssertion;

// Expresiones que envuelven un valor sin cambiarlo: «(x)», «x as T», «x satisfies T», «<T>x».
function isWrapper(node: ts.Node): node is Wrapper {
  return (
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isSatisfiesExpression(node) ||
    ts.isTypeAssertionExpression(node)
  );
}

function unwrap(node: ts.Node | undefined): ts.Node | undefined {
  let current = node;
  while (current !== undefined && isWrapper(current)) {
    current = current.expression;
  }
  return current;
}

const isFunctionValue = (node: ts.Node | undefined): boolean =>
  node !== undefined && (ts.isArrowFunction(node) || ts.isFunctionExpression(node));

function textOfName(name: ts.Node | undefined): string | undefined {
  const named =
    name !== undefined &&
    (ts.isIdentifier(name) || ts.isPrivateIdentifier(name) || ts.isStringLiteral(name) || ts.isNumericLiteral(name));
  return named ? name.text : undefined;
}

// Nombre del dueño de un objeto literal: la variable que lo guarda o «default» si es la exportación por defecto.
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

type Member =
  | ts.MethodDeclaration
  | ts.GetAccessorDeclaration
  | ts.SetAccessorDeclaration
  | ts.PropertyDeclaration
  | ts.PropertyAssignment;

function isMember(node: ts.Node): node is Member {
  return (
    ts.isMethodDeclaration(node) ||
    ts.isGetAccessorDeclaration(node) ||
    ts.isSetAccessorDeclaration(node) ||
    ts.isPropertyDeclaration(node) ||
    ts.isPropertyAssignment(node)
  );
}

// Nombre de un miembro con su dueño: la clase («Clase.método») o el objeto literal exportado («api.método»).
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

// Identificador estable de una declaración: «ruta#nombre», «ruta#Clase.miembro», «ruta#objeto.miembro» o
// «ruta#default». Lo usan el inventario, las referencias de las pruebas y la lista de excepciones.
export function declarationId(root: string, node: ts.Node): string | undefined {
  const name = declarationName(node);
  return name === undefined ? undefined : `${toPosixPath(root, node.getSourceFile().fileName)}#${name}`;
}

const HIDDEN = ts.ModifierFlags.Private | ts.ModifierFlags.Protected;

// Miembro público (los #privados no tienen modificador: se reconocen por el nombre).
const isPublic = (member: Member): boolean =>
  (ts.getCombinedModifierFlags(member) & HIDDEN) === 0 && !ts.isPrivateIdentifier(member.name);

// Miembro con comportamiento: método o accesor con cuerpo, o propiedad cuyo valor es una función.
function hasBehaviour(member: Member): boolean {
  if (ts.isPropertyDeclaration(member) || ts.isPropertyAssignment(member)) {
    return isFunctionValue(unwrap(member.initializer));
  }
  return member.body !== undefined;
}

function classMembers(cls: ts.ClassDeclaration): ts.Node[] {
  return cls.members.filter((member) => isMember(member) && isPublic(member) && hasBehaviour(member));
}

function objectMembers(object: ts.ObjectLiteralExpression): ts.Node[] {
  return object.properties.filter((property) => isMember(property) && hasBehaviour(property));
}

function valueNodes(declaration: ts.Node, value: ts.Node | undefined): ts.Node[] {
  if (isFunctionValue(value)) {
    return [declaration];
  }
  return value !== undefined && ts.isObjectLiteralExpression(value) ? objectMembers(value) : [];
}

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

function toSymbol(root: string, node: ts.Node): InventorySymbol | undefined {
  const id = declarationId(root, node);
  if (id === undefined) {
    return undefined;
  }
  const file = node.getSourceFile();
  const line = file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1;
  return { id, location: `${toPosixPath(root, file.fileName)}:${String(line)}` };
}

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

// Complejidad: O(s log s), s = declaraciones exportadas y miembros de clase u objeto de los archivos de src/ (una
// pasada con un Map para quitar duplicados, como el getter y el setter de un mismo nombre, y el orden final).
export function collectSymbols(root: string, sourceFiles: readonly SourceFile[]): InventorySymbol[] {
  const unique = new Map<string, InventorySymbol>();
  for (const sourceFile of sourceFiles) {
    for (const symbol of fileSymbols(root, sourceFile)) {
      unique.set(symbol.id, unique.get(symbol.id) ?? symbol);
    }
  }
  return [...unique.values()].sort((a, b) => a.id.localeCompare(b.id));
}
