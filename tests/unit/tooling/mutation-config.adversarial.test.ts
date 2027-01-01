// Prueba adversarial de vitest.mutation.config.ts (001 T034, 015 T010), de test-breaker. mutation-config.test.ts mira
// solo los imports directos de los archivos de tests/unit/tooling/; una prueba de ahí que importa un ayudante de
// tests/support/ o un módulo de scripts/ que a su vez importa código del backend también podría matar mutantes, y la
// configuración de Stryker la deja afuera. Acá se sigue el grafo completo de imports, con la resolución del compilador.
import { readdirSync } from 'node:fs';
import { join, relative } from 'node:path';

import ts from 'typescript';
import { describe, expect, it } from 'vitest';

import { REPO_ROOT } from './fixture-tree.ts';

const TOOLING_DIR = join(REPO_ROOT, 'tests/unit/tooling');
const OPTIONS = ts.parseJsonConfigFileContent(
  ts.readConfigFile(join(REPO_ROOT, 'tsconfig.tooling.json'), (path) => ts.sys.readFile(path)).config,
  ts.sys,
  REPO_ROOT,
).options;

/** Indica si una ruta relativa a la raíz es código que Stryker muta (el backend, sin los modelos de tla-ts). */
const isMutated = (path: string): boolean =>
  path.startsWith('src/backend/') && !path.startsWith('src/backend/tla-tsTest/');

/** Archivos propios del repositorio que importa `file` (sin node_modules), resueltos como el compilador. */
function localImports(file: string): string[] {
  const text = ts.sys.readFile(file) ?? '';
  return ts
    .preProcessFile(text, true, true)
    .importedFiles.map(({ fileName }) => ts.resolveModuleName(fileName, file, OPTIONS, ts.sys).resolvedModule)
    .filter((resolved) => resolved !== undefined && !resolved.isExternalLibraryImport)
    .map((resolved) => resolved?.resolvedFileName ?? '');
}

/**
 * Recorre en anchura el grafo de imports desde los archivos de tests/unit/tooling/ y devuelve cada camino que llega a
 * código que se muta. Complejidad: O(V + E); V = archivos alcanzados, E = imports entre ellos.
 */
function pathsToMutatedCode(dir: string): string[] {
  const starts = readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.[mc]?ts$/.test(file))
    .map((file) => join(dir, file));
  const parent = new Map<string, string | undefined>(starts.map((file) => [file, undefined]));
  const queue = [...starts];
  const found: string[] = [];
  for (let index = 0; index < queue.length; index += 1) {
    const file = queue[index] ?? '';
    for (const next of localImports(file)) {
      if (parent.has(next)) {
        continue;
      }
      parent.set(next, file);
      if (isMutated(relative(REPO_ROOT, next))) {
        found.push(`${relative(REPO_ROOT, file)} -> ${relative(REPO_ROOT, next)}`);
      } else {
        queue.push(next);
      }
    }
  }
  return found;
}

describe('vitest.mutation.config.ts, following imports transitively', () => {
  it('leaves out no tooling test that reaches mutated code through tests/support/ or scripts/', () => {
    expect(pathsToMutatedCode(TOOLING_DIR)).toEqual([]);
  });

  // Control del control: desde las pruebas de lib, que sí importan el backend, el recorrido lo encuentra.
  it('finds the mutated code that the tests of lib import (control)', () => {
    expect(pathsToMutatedCode(join(REPO_ROOT, 'tests/unit/lib')).length).toBeGreaterThan(0);
  });
});
