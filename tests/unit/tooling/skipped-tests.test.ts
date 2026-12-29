// Control en tiempo de ejecución de las pruebas salteadas o pendientes (001 T006, §28.3 #4): corre Vitest de verdad,
// con la configuración del repositorio copiada a un árbol temporal, y exige código distinto de 0 para toda forma de
// saltear o dejar pendiente una prueba, incluidas las que el control por nombres no ve (opciones, skip del contexto,
// una API armada con test.extend). Los casos «todo-option» y «context-skip» vienen de check-forbidden.adversarial2 con
// el mismo código. Una prueba que queda afuera por un filtro (-t) no cuenta.
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, symlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { beforeAll, afterAll, describe, expect, it } from 'vitest';

import { makeTree, removeTrees, REPO_ROOT } from './fixture-tree.ts';

const VITEST = join(REPO_ROOT, 'node_modules/vitest/vitest.mjs');
// Cada corrida de Vitest arranca un proceso y un servidor de Vite: unos segundos.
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
  // Mismo código que check-forbidden.adversarial2: prueba pendiente por opciones.
  'tests/unit/todo-option.test.ts':
    "import { expect, it } from 'vitest';\n\nit('copies', { todo: true }, () => {\n  expect(1 + 1).toBe(2);\n});\n",
  // Mismo código que check-forbidden.adversarial2: skip del contexto desestructurado.
  'tests/unit/context-skip.test.ts':
    "import { expect, it } from 'vitest';\n\nit('copies', ({ skip }) => {\n  skip();\n  expect(1 + 1).toBe(2);\n});\n",
  'tests/unit/skip-option.test.ts':
    "import { expect, it } from 'vitest';\n\nit('copies', { skip: true }, () => {\n  expect(1 + 1).toBe(2);\n});\n",
  'tests/unit/extended.test.ts':
    "import { expect, test } from 'vitest';\n\nconst spec = test.extend({});\n\n" +
    "spec.skip('copies', () => {\n  expect(1 + 1).toBe(2);\n});\n",
  'tests/unit/plain.test.ts':
    "import { expect, it } from 'vitest';\n\nit('copies', () => {\n  expect(1 + 1).toBe(2);\n});\n\n" +
    "it('counts', () => {\n  expect(2 + 2).toBe(4);\n});\n",
};

let root = '';

function vitest(args: readonly string[]): { status: number | null; stderr: string } {
  const result = spawnSync(process.execPath, [VITEST, 'run', '--project', 'unit', ...args], {
    cwd: root,
    encoding: 'utf8',
    timeout: RUN_TIMEOUT_MS,
  });
  return { status: result.status, stderr: result.stderr };
}

beforeAll(() => {
  root = makeTree(TESTS);
  for (const file of CONFIG_FILES) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    copyFileSync(join(REPO_ROOT, file), join(root, file));
  }
  symlinkSync(join(REPO_ROOT, 'node_modules'), join(root, 'node_modules'));
});

afterAll(removeTrees);

describe('a Vitest run with the repository configuration', () => {
  it.each(['todo-option', 'context-skip', 'skip-option', 'extended'])(
    'fails and names the test in tests/unit/%s.test.ts',
    (name) => {
      const run = vitest([`tests/unit/${name}.test.ts`]);

      expect(run.stderr).toContain(`tests/unit/${name}.test.ts > copies`);
      expect(run.status).not.toBe(0);
    },
    RUN_TIMEOUT_MS,
  );

  it(
    'passes when every test runs (control)',
    () => {
      expect(vitest(['tests/unit/plain.test.ts']).status).toBe(0);
    },
    RUN_TIMEOUT_MS,
  );

  it(
    'does not count the tests that -t leaves out',
    () => {
      const run = vitest(['tests/unit/plain.test.ts', '-t', 'copies']);

      expect(run.stderr).not.toContain('salteada');
      expect(run.status).toBe(0);
    },
    RUN_TIMEOUT_MS,
  );

  it(
    'still counts a skipped test whose name matches -t',
    () => {
      expect(vitest(['tests/unit/skip-option.test.ts', '-t', 'copies']).status).not.toBe(0);
    },
    RUN_TIMEOUT_MS,
  );
});
