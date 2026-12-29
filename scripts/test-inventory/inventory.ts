import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { Project } from 'ts-morph';

import type { InventoryException } from './exceptions.ts';
import type { MatrixRow } from './matrix.ts';
import { collectReferences } from './references.ts';
import { collectSymbols } from './symbols.ts';

// Todas las extensiones de TypeScript: un .mts o .cts exporta comportamiento igual que un .ts.
// Los modelos de tla-ts quedan fuera (015 T034): los comprueba `make test-tla`, no una prueba de Vitest.
const SOURCE_GLOBS = [
  'src/**/*.{ts,mts,cts}',
  '!src/**/*.d.{ts,mts,cts}',
  '!src/**/*.spec.ts',
  '!src/backend/tla-tsTest/**',
];
// Pruebas de tests/ y, para los componentes de Angular (NC-001.12), los .spec.ts junto al código.
const TEST_GLOBS = ['tests/**/*.test.ts', 'tests/**/*.spec.ts', 'src/**/*.spec.ts'];

/**
 * Resultado de un inventario: la tabla completa y los problemas encontrados.
 */
export interface InventoryResult {
  /** Una fila por símbolo de `src/`, ordenada por id. */
  readonly rows: readonly MatrixRow[];
  /** Filas sin prueba y sin excepción. Si no está vacío, el CLI falla. */
  readonly missing: readonly MatrixRow[];
  /** Ids de excepciones que ya no corresponden a ningún símbolo. */
  readonly staleExceptions: readonly string[];
  /** Ids de excepciones sin motivo escrito. */
  readonly unjustifiedExceptions: readonly string[];
}

/**
 * Crea el proyecto de ts-morph del repositorio, con sus alias si existen.
 *
 * @param root - Raíz del repositorio.
 * @returns El proyecto. Con `tsconfig.base.json` usa sus alias (`@domain/*`…); sin él, la resolución por
 * defecto alcanza para imports relativos.
 */
function createProject(root: string): Project {
  const tsConfigFilePath = join(root, 'tsconfig.base.json');
  // Con la configuración del repositorio se resuelven los alias (@domain/*, @lib/*…); un árbol de prueba sin ella
  // usa la resolución por defecto, que alcanza para imports relativos.
  return existsSync(tsConfigFilePath)
    ? new Project({ tsConfigFilePath, skipAddingFilesFromTsConfig: true })
    : new Project({ compilerOptions: { allowImportingTsExtensions: true, noEmit: true } });
}

/**
 * Convierte globs relativos a la raíz en globs absolutos. Respeta la negación «!».
 *
 * @param root - Raíz del repositorio.
 * @param globs - Globs relativos; los que empiezan con «!» excluyen.
 * @returns Los mismos globs con la raíz delante.
 */
const absoluteGlobs = (root: string, globs: readonly string[]): string[] =>
  globs.map((glob) => (glob.startsWith('!') ? `!${join(root, glob.slice(1))}` : join(root, glob)));

/**
 * Arma el inventario de símbolos de `src/`, lo cruza con las pruebas y con las excepciones.
 *
 * @param root - Raíz del repositorio.
 * @param exceptions - Excepciones declaradas en `exceptions.ts`.
 * @returns La tabla, los símbolos sin prueba, las excepciones viejas y las excepciones sin motivo.
 *
 * Efectos: lee y analiza los archivos de `src/` y de las pruebas con el verificador de tipos. No escribe nada.
 * Complejidad: O(n), n = símbolos de src/ más nodos de referencia de las pruebas (ver collectSymbols y
 * collectReferences); la unión con las excepciones usa un Map.
 */
export function runInventory(root: string, exceptions: readonly InventoryException[]): InventoryResult {
  const project = createProject(root);
  const sources = project.addSourceFilesAtPaths(absoluteGlobs(root, SOURCE_GLOBS));
  const tests = project.addSourceFilesAtPaths(absoluteGlobs(root, TEST_GLOBS));
  const references = collectReferences(root, tests);
  const justified = exceptions.filter((exception) => exception.reason.trim() !== '');
  const reasons = new Map(justified.map((exception) => [exception.id, exception.reason]));
  const rows: MatrixRow[] = collectSymbols(root, sources).map((symbol) => ({
    id: symbol.id,
    location: symbol.location,
    tests: [...(references.get(symbol.id) ?? [])].sort((a, b) => a.localeCompare(b)),
    exception: reasons.get(symbol.id),
  }));
  const known = new Set(rows.map((row) => row.id));
  return {
    rows,
    missing: rows.filter((row) => row.tests.length === 0 && row.exception === undefined),
    staleExceptions: exceptions.filter((exception) => !known.has(exception.id)).map((exception) => exception.id),
    unjustifiedExceptions: exceptions.filter((exception) => exception.reason.trim() === '').map((e) => e.id),
  };
}
