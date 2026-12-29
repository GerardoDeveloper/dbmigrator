import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { Project } from 'ts-morph';

import type { InventoryException } from './exceptions.ts';
import type { MatrixRow } from './matrix.ts';
import { collectReferences } from './references.ts';
import { collectSymbols } from './symbols.ts';

// Todas las extensiones de TypeScript: un .mts o .cts exporta comportamiento igual que un .ts.
const SOURCE_GLOBS = ['src/**/*.{ts,mts,cts}', '!src/**/*.d.{ts,mts,cts}', '!src/**/*.spec.ts'];
// Pruebas de tests/ y, para los componentes de Angular (NC-001.12), los .spec.ts junto al código.
const TEST_GLOBS = ['tests/**/*.test.ts', 'tests/**/*.spec.ts', 'src/**/*.spec.ts'];

export interface InventoryResult {
  readonly rows: readonly MatrixRow[];
  readonly missing: readonly MatrixRow[];
  readonly staleExceptions: readonly string[];
  readonly unjustifiedExceptions: readonly string[];
}

function createProject(root: string): Project {
  const tsConfigFilePath = join(root, 'tsconfig.base.json');
  // Con la configuración del repositorio se resuelven los alias (@domain/*, @lib/*…); un árbol de prueba sin ella
  // usa la resolución por defecto, que alcanza para imports relativos.
  return existsSync(tsConfigFilePath)
    ? new Project({ tsConfigFilePath, skipAddingFilesFromTsConfig: true })
    : new Project({ compilerOptions: { allowImportingTsExtensions: true, noEmit: true } });
}

const absoluteGlobs = (root: string, globs: readonly string[]): string[] =>
  globs.map((glob) => (glob.startsWith('!') ? `!${join(root, glob.slice(1))}` : join(root, glob)));

// Complejidad: O(n), n = símbolos de src/ más nodos de referencia de las pruebas (ver collectSymbols y
// collectReferences); la unión con las excepciones usa un Map.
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
