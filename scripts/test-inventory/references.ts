import { SyntaxKind, type BindingElement, type SourceFile, type Symbol as MorphSymbol } from 'ts-morph';

import { toPosixPath } from '../tooling/files.ts';
import { declarationId } from './symbols.ts';

/**
 * Mapa de id de símbolo a los archivos de prueba que lo referencian. Los archivos se ordenan al final, en la fila.
 */
export type ReferenceMap = Map<string, Set<string>>;

/**
 * Resuelve un alias de importación a su símbolo original.
 *
 * @param symbol - Símbolo, posiblemente un alias.
 * @returns El símbolo original, o el mismo si no es alias.
 */
function resolveAlias(symbol: MorphSymbol): MorphSymbol {
  return symbol.getAliasedSymbol() ?? symbol;
}

/**
 * Calcula los ids de las declaraciones de un símbolo, después de resolver el alias.
 *
 * @param root - Raíz del repositorio, para armar ids relativos.
 * @param symbol - Símbolo a resolver. `undefined` no aporta ids.
 * @returns Los ids de sus declaraciones; vacío si ninguna tiene id.
 */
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

/**
 * Busca la propiedad que toma una desestructuración «const { area } = <valor>».
 *
 * @param element - Elemento de la desestructuración.
 * @returns El símbolo de la propiedad en el tipo del valor, o `undefined` si el valor no tiene tipo de objeto.
 *
 * Por qué: incluye «await import(...)», el patrón de vi.mock. Se busca por el nombre original de la
 * propiedad, porque el nombre local es una variable nueva.
 */
function destructuredSymbol(element: BindingElement): MorphSymbol | undefined {
  const value = element.getParent().getParentIfKind(SyntaxKind.VariableDeclaration)?.getInitializer();
  const name = element.getPropertyNameNode()?.getText() ?? element.getName();
  return value?.getType().getProperty(name);
}

/**
 * Lista los símbolos que un archivo de prueba referencia.
 *
 * @param testFile - Archivo de prueba ya parseado.
 * @returns Lo importado (también a través de un index.ts que reexporta), los accesos a propiedades (métodos
 * de una clase u objeto importado y miembros de un `import * as`) y lo desestructurado. Puede traer
 * `undefined` para lo que no se resuelve.
 */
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

/**
 * Registra que un archivo de prueba referencia un símbolo.
 *
 * @param references - Mapa a completar. Se modifica en el lugar.
 * @param id - Id del símbolo.
 * @param testPath - Ruta del archivo de prueba, con «/».
 *
 * Efectos: modifica `references`. Un archivo se suma una sola vez por símbolo (es un Set).
 */
function addReference(references: ReferenceMap, id: string, testPath: string): void {
  const tests = references.get(id) ?? new Set<string>();
  tests.add(testPath);
  references.set(id, tests);
}

/**
 * Arma el mapa de referencias de todos los archivos de prueba.
 *
 * @param root - Raíz del repositorio, para las rutas relativas de las pruebas.
 * @param testFiles - Archivos de prueba ya cargados en el proyecto.
 * @returns El mapa de id de símbolo a archivos de prueba.
 *
 * Complejidad: O(t), t = nodos de importación, de acceso a propiedad y de desestructuración de los archivos de
 * prueba (cada uno se resuelve una vez con el verificador de tipos).
 */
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
