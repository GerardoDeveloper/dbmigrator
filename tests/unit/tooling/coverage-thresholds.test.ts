// Umbrales de cobertura de las capas que §16.8 no nombra (001 T034, NC-001.16): corre Vitest de verdad, con la
// configuración del repositorio copiada a un árbol temporal, y exige que `lib`, `shared`, `main` y `engine-host` fallen
// por debajo de su mínimo, que una capa sin código todavía no falle y que los archivos que no son .ts (los JSON de
// i18n de shared) no cuenten.
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, symlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { LAYER_THRESHOLDS } from '../../../scripts/quality-thresholds.ts';
import { makeTree, removeTrees, REPO_ROOT } from './fixture-tree.ts';

const VITEST = join(REPO_ROOT, 'node_modules/vitest/vitest.mjs');
// Cada corrida de Vitest con cobertura arranca un proceso y un servidor de Vite: unos segundos.
const RUN_TIMEOUT_MS = 90_000;
const CONFIG_FILES = [
  'package.json',
  'vitest.config.ts',
  'tsconfig.json',
  'tsconfig.base.json',
  'scripts/quality-thresholds.ts',
  'scripts/vitest-projects.ts',
  'scripts/vitest-reporters/skipped-tests.ts',
];
// Carpeta de cada capa nueva, con una subcarpeta como las del repositorio.
const NEW_LAYERS: Readonly<Record<string, string>> = {
  lib: 'src/backend/lib/retry',
  shared: 'src/backend/shared/utils',
  main: 'src/backend/main/ipc',
  'engine-host': 'src/backend/engine-host/worker-pool',
};
// Dos funciones de una línea de cuerpo: si la prueba llama solo a la primera, la cobertura de líneas queda cerca del
// 60 %, debajo de todos los mínimos.
const SOURCE =
  'export function covered(): number {\n  return 1;\n}\n\nexport function uncovered(): number {\n  return 2;\n}\n';

// Archivos de las capas que todavía no tienen código, como en el repositorio: solo .gitkeep y los JSON de i18n.
const WITHOUT_CODE: Readonly<Record<string, string>> = {
  'src/backend/domain/.gitkeep': '',
  'src/backend/lib/.gitkeep': '',
  'src/backend/main/supervisor/.gitkeep': '',
  'src/backend/engine-host/worker-pool/.gitkeep': '',
  'src/backend/shared/contracts/.gitkeep': '',
  'src/backend/shared/i18n/en.json': '{ "app.title": "DBMigrator" }\n',
  'src/backend/shared/i18n/es-AR.json': '{ "app.title": "DBMigrator" }\n',
  'src/backend/shared/i18n/README.md': '# i18n\n',
};

/**
 * Arma el árbol: la configuración del repositorio, un fuente por capa pedida y una prueba que los importa.
 *
 * @param dirs - Carpetas de las capas que llevan fuente.
 * @param callUncovered - `true` para que la prueba llame a las dos funciones (100 %); `false`, solo a la primera.
 * @param extra - Archivos adicionales del árbol (carpetas vacías, JSON de i18n).
 */
function tree(dirs: readonly string[], callUncovered: boolean, extra: Readonly<Record<string, string>> = {}): string {
  const files: Record<string, string> = { ...extra };
  const imports: string[] = [];
  const calls: string[] = ['  expect(1 + 1).toBe(2);'];
  for (const [index, dir] of dirs.entries()) {
    files[`${dir}/a.ts`] = SOURCE;
    imports.push(`import * as m${String(index)} from '../../${dir}/a.ts';`);
    calls.push(`  expect(m${String(index)}.covered()).toBe(1);`);
    if (callUncovered) {
      calls.push(`  expect(m${String(index)}.uncovered()).toBe(2);`);
    }
  }
  files['tests/unit/layers.test.ts'] =
    `import { expect, it } from 'vitest';\n\n${imports.join('\n')}\n\nit('calls', () => {\n${calls.join('\n')}\n});\n`;
  const root = makeTree(files);
  for (const file of CONFIG_FILES) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    copyFileSync(join(REPO_ROOT, file), join(root, file));
  }
  symlinkSync(join(REPO_ROOT, 'node_modules'), join(root, 'node_modules'));
  return root;
}

function coverage(root: string): { status: number | null; output: string } {
  const result = spawnSync(process.execPath, [VITEST, 'run', '--project', 'unit', '--coverage'], {
    cwd: root,
    encoding: 'utf8',
    timeout: RUN_TIMEOUT_MS,
  });
  return { status: result.status, output: `${result.stdout}\n${result.stderr}` };
}

afterEach(removeTrees);

describe('the coverage thresholds of NC-001.16', () => {
  it('fix the minimums that Gerardo chose for lib, shared, main and engine-host', () => {
    const byLayer = new Map(LAYER_THRESHOLDS.map((threshold) => [threshold.layer, threshold]));

    expect(byLayer.get('lib')).toEqual({
      layer: 'lib',
      glob: 'src/backend/lib/**',
      lines: 95,
      branches: 90,
      mutation: 80,
    });
    expect(byLayer.get('shared')).toEqual({
      layer: 'shared',
      glob: 'src/backend/shared/**',
      lines: 95,
      branches: 90,
      mutation: 80,
    });
    expect(byLayer.get('main')).toEqual({
      layer: 'main',
      glob: 'src/backend/main/**',
      lines: 85,
      branches: 80,
      mutation: 70,
    });
    expect(byLayer.get('engine-host')).toEqual({
      layer: 'engine-host',
      glob: 'src/backend/engine-host/**',
      lines: 85,
      branches: 80,
      mutation: 70,
    });
  });

  it(
    'fails a Vitest run when each new layer is below its line minimum',
    () => {
      const run = coverage(tree(Object.values(NEW_LAYERS), false));

      for (const [layer, dir] of Object.entries(NEW_LAYERS)) {
        const minimum = LAYER_THRESHOLDS.find((threshold) => threshold.layer === layer)?.lines;
        const glob = `${dir.split('/').slice(0, 3).join('/')}/**`;
        expect(run.output).toContain(`does not meet "${glob}" threshold (${String(minimum)}%)`);
      }
      expect(run.status).not.toBe(0);
    },
    RUN_TIMEOUT_MS,
  );

  it(
    'passes when the new layers are covered and shared also holds i18n JSON (control)',
    () => {
      const run = coverage(tree(Object.values(NEW_LAYERS), true, WITHOUT_CODE));

      expect(run.output).not.toContain('does not meet');
      expect(run.status).toBe(0);
    },
    RUN_TIMEOUT_MS,
  );

  it(
    'passes while the new layers have no code yet, with only .gitkeep and the i18n JSON of shared',
    () => {
      const run = coverage(tree([], false, WITHOUT_CODE));

      expect(run.output).not.toContain('does not meet');
      expect(run.status).toBe(0);
    },
    RUN_TIMEOUT_MS,
  );
});
