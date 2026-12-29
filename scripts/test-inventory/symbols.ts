import {
  Node,
  Scope,
  SyntaxKind,
  type ClassDeclaration,
  type FunctionDeclaration,
  type MethodDeclaration,
  type SourceFile,
  type VariableDeclaration,
} from 'ts-morph';

import { toPosixPath } from '../tooling/files.ts';

export interface InventorySymbol {
  readonly id: string;
  readonly location: string;
}

// Identificador estable de una declaración: «ruta#nombre» o «ruta#Clase.método». Lo usan el inventario, las
// referencias de las pruebas y la lista de excepciones.
export function declarationId(root: string, node: Node | InventoriedNode): string | undefined {
  const file = toPosixPath(root, node.getSourceFile().getFilePath());
  const method = node.asKind(SyntaxKind.MethodDeclaration);
  if (method !== undefined) {
    const owner = method.getParentIfKind(SyntaxKind.ClassDeclaration);
    return owner === undefined ? undefined : `${file}#${owner.getName() ?? 'default'}.${method.getName()}`;
  }
  const named = node.asKind(SyntaxKind.FunctionDeclaration) ?? node.asKind(SyntaxKind.VariableDeclaration);
  return named === undefined ? undefined : `${file}#${named.getName() ?? 'default'}`;
}

// Declaraciones que entran al inventario. Se tipan como unión (no como Node) porque las clases de ts-morph se arman
// con mixins y typescript-eslint no las reconoce como instancias de Node.
type InventoriedNode = FunctionDeclaration | VariableDeclaration | MethodDeclaration;

function isFunctionVariable(node: Node): node is VariableDeclaration {
  if (!Node.isVariableDeclaration(node)) {
    return false;
  }
  const initializer = node.getInitializer();
  return Node.isArrowFunction(initializer) || Node.isFunctionExpression(initializer);
}

function isPublicImplementedMethod(node: Node): node is MethodDeclaration {
  if (!Node.isMethodDeclaration(node) || node.getBody() === undefined) {
    return false;
  }
  // Los #privados no tienen scope de TypeScript: se reconocen por el nombre.
  return node.getScope() === Scope.Public && !node.getName().startsWith('#');
}

function classMethods(cls: ClassDeclaration): MethodDeclaration[] {
  return cls.getMembers().filter(isPublicImplementedMethod);
}

function inventoriedNodes(declaration: Node): InventoriedNode[] {
  if (Node.isFunctionDeclaration(declaration) && declaration.hasBody()) {
    return [declaration];
  }
  if (isFunctionVariable(declaration)) {
    return [declaration];
  }
  return Node.isClassDeclaration(declaration) ? classMethods(declaration) : [];
}

function toSymbol(root: string, node: InventoriedNode): InventorySymbol | undefined {
  const id = declarationId(root, node);
  if (id === undefined) {
    return undefined;
  }
  const location = `${toPosixPath(root, node.getSourceFile().getFilePath())}:${String(node.getStartLineNumber())}`;
  return { id, location };
}

function fileSymbols(root: string, sourceFile: SourceFile): InventorySymbol[] {
  const found: InventorySymbol[] = [];
  for (const declarations of sourceFile.getExportedDeclarations().values()) {
    // Las reexportaciones (index.ts) apuntan a declaraciones de otro archivo: se inventarían en su archivo.
    const own = declarations.filter((node) => node.getSourceFile() === sourceFile);
    for (const node of own.flatMap(inventoriedNodes)) {
      const symbol = toSymbol(root, node);
      if (symbol !== undefined) {
        found.push(symbol);
      }
    }
  }
  return found;
}

// Complejidad: O(s), s = declaraciones exportadas y miembros de clase de los archivos de src/.
export function collectSymbols(root: string, sourceFiles: readonly SourceFile[]): InventorySymbol[] {
  const unique = new Map<string, InventorySymbol>();
  for (const sourceFile of sourceFiles) {
    for (const symbol of fileSymbols(root, sourceFile)) {
      unique.set(symbol.id, unique.get(symbol.id) ?? symbol);
    }
  }
  return [...unique.values()].sort((a, b) => a.id.localeCompare(b.id));
}
