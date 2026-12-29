// Proyecto bench con Vitest 5 (001 T006, devolución 3, H2): `npm run test:bench` elige la variante de benchmarks que
// arma Vitest 5 («bench (bench)»), y ninguna corrida mezcla pruebas y benchmarks: `vitest run` no corre los benchmarks
// ni repite las pruebas en el proyecto bench, y `vitest bench` corre cada benchmark una sola vez. Corre Vitest de verdad
// con la configuración del repositorio copiada a un árbol temporal.
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, symlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { makeTree, removeTrees, REPO_ROOT, runNode } from './fixture-tree.ts';

const VITEST = join(REPO_ROOT, 'node_modules/vitest/vitest.mjs');
const RUN_TIMEOUT_MS = 60_000;
const CONFIG_FILES = [
  'package.json',
  'vitest.config.ts',
  'tsconfig.json',
  'tsconfig.base.json',
  'scripts/quality-thresholds.ts',
  'scripts/vitest-projects.ts',
  'scripts/vitest-reporters/skipped-tests.ts',
];

const TESTS: Readonly<Record<string, string>> = {
  'tests/unit/plain.test.ts':
    "import { expect, it } from 'vitest';\n\nit('adds', () => {\n  expect(1 + 1).toBe(2);\n});\n",
  'tests/bench/sum.bench.ts':
    "import { test } from 'vitest';\n\ntest('sums', async ({ bench }) => {\n  await bench('sum', () => 1 + 1).run(" +
    '{ iterations: 2, time: 0, warmupIterations: 0, warmupTime: 0 });\n});\n',
};

let root = '';

// Sin colores, para leer los totales del resumen como texto.
const PLAIN = { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' };

const vitest = (args: readonly string[]): { status: number | null; output: string } => {
  const options = { cwd: root, encoding: 'utf8', timeout: RUN_TIMEOUT_MS, env: PLAIN } as const;
  const result = spawnSync(process.execPath, [VITEST, ...args], options);
  return { status: result.status, output: `${result.stdout}\n${result.stderr}` };
};

beforeAll(() => {
  root = makeTree(TESTS);
  for (const file of CONFIG_FILES) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    copyFileSync(join(REPO_ROOT, file), join(root, file));
  }
  symlinkSync(join(REPO_ROOT, 'node_modules'), join(root, 'node_modules'));
});

afterAll(removeTrees);

describe('the bench project with Vitest 5', () => {
  it(
    'runs the benchmarks with npm run test:bench (scripts/vitest-project.ts bench) and nothing else',
    () => {
      const run = runNode('scripts/vitest-project.ts', ['bench'], root);
      const output = `${run.stdout}\n${run.stderr}`;

      expect(output).toContain('bench (bench)');
      expect(output).toContain('tests/bench/sum.bench.ts');
      expect(output).not.toContain('tests/unit/plain.test.ts');
      expect(run.status).toBe(0);
    },
    RUN_TIMEOUT_MS,
  );

  it(
    'runs each benchmark once in an unfiltered vitest bench',
    () => {
      const run = vitest(['bench', '--run']);

      expect(run.output).toMatch(/Test Files\s+1 passed \(1\)/u);
      expect(run.status).toBe(0);
    },
    RUN_TIMEOUT_MS,
  );

  it(
    'runs each test once and no benchmark in an unfiltered vitest run (the run Stryker does)',
    () => {
      const run = vitest(['run']);

      expect(run.output).not.toContain('sum.bench.ts');
      expect(run.output).toMatch(/Tests\s+1 passed \(1\)/u);
      expect(run.status).toBe(0);
    },
    RUN_TIMEOUT_MS,
  );

  it(
    'runs no foreign tests in vitest run --project bench',
    () => {
      expect(vitest(['run', '--project', 'bench']).output).not.toContain('tests/unit/plain.test.ts');
    },
    RUN_TIMEOUT_MS,
  );
});
