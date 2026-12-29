import { SyntaxKind, type BindingElement, type SourceFile, type Symbol as MorphSymbol } from 'ts-morph';

import { toPosixPath } from '../tooling/files.ts';
import { declarationId } from './symbols.ts';

// Mapa símbolo → pruebas que lo referencian (ordenadas al final).
export type ReferenceMap = Map<string, Set<string>>;

function resolveAlias(symbol: MorphSymbol): MorphSymbol {
  return symbol.getAliasedSymbol() ?? symbol;
}

function symbolIds(root: string, symbol: MorphSymbol | undefined): string[] {
  if (symbol === undefined) {
    return [];
  }
  const ids: string[] = [];
  for (const declaration of resolveAlias(symbol).getDeclarations()) {
    const id = declarationId(root, declaration.compilerNode);
    if (id !== undefined) {
      ids.push(id);
    }
  }
  return ids;
}

// Propiedad que toma una desestructuración «const { area } = <valor>», incluido «await import(...)» (el patrón de
// vi.mock): se busca por nombre en el tipo del valor, porque el nombre local es una variable nueva.
function destructuredSymbol(element: BindingElement): MorphSymbol | undefined {
  const value = element.getParent().getParentIfKind(SyntaxKind.VariableDeclaration)?.getInitializer();
  const name = element.getPropertyNameNode()?.getText() ?? element.getName();
  return value?.getType().getProperty(name);
}

// Referencias que cuentan: lo importado (funciones, también a través de un index.ts que reexporta), los accesos a
// propiedades (métodos de una clase u objeto importado y miembros de un `import * as`) y lo desestructurado.
function referencedSymbols(testFile: SourceFile): (MorphSymbol | undefined)[] {
  const imported = testFile
    .getImportDeclarations()
    .flatMap((declaration) => [
      ...declaration.getNamedImports().map((specifier) => specifier.getAliasNode() ?? specifier.getNameNode()),
      ...[declaration.getDefaultImport()].filter((node) => node !== undefined),
    ]);
  const accessed = testFile
    .getDescendantsOfKind(SyntaxKind.PropertyAccessExpression)
    .map((access) => access.getNameNode());
  const destructured = testFile.getDescendantsOfKind(SyntaxKind.BindingElement).map(destructuredSymbol);
  return [...[...imported, ...accessed].map((node) => node.getSymbol()), ...destructured];
}

function addReference(references: ReferenceMap, id: string, testPath: string): void {
  const tests = references.get(id) ?? new Set<string>();
  tests.add(testPath);
  references.set(id, tests);
}

// Complejidad: O(t), t = nodos de importación, de acceso a propiedad y de desestructuración de los archivos de prueba (cada uno se resuelve
// una vez con el verificador de tipos).
export function collectReferences(root: string, testFiles: readonly SourceFile[]): ReferenceMap {
  const references: ReferenceMap = new Map();
  for (const testFile of testFiles) {
    const testPath = toPosixPath(root, testFile.getFilePath());
    for (const symbol of referencedSymbols(testFile)) {
      for (const id of symbolIds(root, symbol)) {
        addReference(references, id, testPath);
      }
    }
  }
  return references;
}
