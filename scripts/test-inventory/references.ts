import { Node, SyntaxKind, type SourceFile, type Symbol as MorphSymbol } from 'ts-morph';

import { toPosixPath } from '../tooling/files.ts';
import { declarationId } from './symbols.ts';

// Mapa símbolo → pruebas que lo referencian (ordenadas al final).
export type ReferenceMap = Map<string, Set<string>>;

function resolveAlias(symbol: MorphSymbol): MorphSymbol {
  return symbol.getAliasedSymbol() ?? symbol;
}

function referencedIds(root: string, node: Node): string[] {
  const symbol = node.getSymbol();
  if (symbol === undefined) {
    return [];
  }
  const ids: string[] = [];
  for (const declaration of resolveAlias(symbol).getDeclarations()) {
    const id = declarationId(root, declaration);
    if (id !== undefined) {
      ids.push(id);
    }
  }
  return ids;
}

// Nodos que cuentan como referencia: lo importado (funciones, también a través de un index.ts que reexporta) y los
// accesos a propiedades (métodos de una clase importada y miembros de un `import * as`).
function referenceNodes(testFile: SourceFile): Node[] {
  const imported = testFile
    .getImportDeclarations()
    .flatMap((declaration) => [
      ...declaration.getNamedImports().map((specifier) => specifier.getAliasNode() ?? specifier.getNameNode()),
      ...[declaration.getDefaultImport()].filter((node) => node !== undefined),
    ]);
  const accessed = testFile
    .getDescendantsOfKind(SyntaxKind.PropertyAccessExpression)
    .map((access) => access.getNameNode());
  return [...imported, ...accessed];
}

function addReference(references: ReferenceMap, id: string, testPath: string): void {
  const tests = references.get(id) ?? new Set<string>();
  tests.add(testPath);
  references.set(id, tests);
}

// Complejidad: O(t), t = nodos de importación y de acceso a propiedad de los archivos de prueba (cada uno se resuelve
// una vez con el verificador de tipos).
export function collectReferences(root: string, testFiles: readonly SourceFile[]): ReferenceMap {
  const references: ReferenceMap = new Map();
  for (const testFile of testFiles) {
    const testPath = toPosixPath(root, testFile.getFilePath());
    for (const node of referenceNodes(testFile)) {
      for (const id of referencedIds(root, node)) {
        addReference(references, id, testPath);
      }
    }
  }
  return references;
}
