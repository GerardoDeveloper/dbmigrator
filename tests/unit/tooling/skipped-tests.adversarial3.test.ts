// Ronda 3 de test-breaker sobre el reporter de pruebas salteadas (001 T006, §28.3 #4): corre Vitest de verdad con la
// configuración del repositorio copiada a un árbol temporal. Ataca formas de saltear que no cubren las pruebas del
// experto (describe.skip anidado, each, runIf, opciones de suite), los filtros (-t con describe anidado, archivo sin
// coincidencias) y falsos positivos en corridas legítimas (it.fails, beforeAll que falla, type tests, chequeos de
// propiedades sin expect, benchmarks). La exigencia de al menos una aserción ya no es de Vitest
// (expect.requireAssertions) sino de ESLint (vitest/expect-expect): acá se comprueba que Vitest no las rechace.
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, symlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { makeTree, removeTrees, REPO_ROOT } from './fixture-tree.ts';

const VITEST = join(REPO_ROOT, 'node_modules/vitest/vitest.mjs');
// Cada corrida de Vitest arranca un proceso y un servidor de Vite.
const RUN_TIMEOUT_MS = 60_000;
const CONFIG_FILES = [
  'package.json',
  'vitest.config.ts',
  'tsconfig.json',
  'tsconfig.base.json',
  'scripts/quality-thresholds.ts',
  'scripts/vitest-project.ts',
  'scripts/vitest-projects.ts',
  'scripts/vitest-reporters/skipped-tests.ts',
];
// El CLI de proyectos del repositorio (copiado al árbol): arma él mismo los argumentos de Vitest.
const PROJECT_SCRIPT = 'scripts/vitest-project.ts';

const HEADER = "import { beforeAll, describe, expect, expectTypeOf, it, test } from 'vitest';\n\n";
const PASS = '() => {\n  expect(1 + 1).toBe(2);\n}';

const TESTS: Readonly<Record<string, string>> = {
  // describe.skip dentro de un describe que corre: la prueba de adentro queda salteada por su código.
  'tests/unit/nested-skip.test.ts':
    HEADER +
    `describe('outer', () => {\n  describe.skip('inner', () => {\n    it('copies', ${PASS});\n  });\n` +
    `  it('runs', ${PASS});\n});\n`,
  'tests/unit/each-skip.test.ts': HEADER + `it.skip.each([1, 2])('copies %i', ${PASS.replace('()', '(_n)')});\n`,
  'tests/unit/run-if.test.ts': HEADER + `test.runIf(false)('copies', ${PASS});\nit('runs', ${PASS});\n`,
  'tests/unit/suite-option.test.ts':
    HEADER + `describe('group', { skip: true }, () => {\n  it('copies', ${PASS});\n});\nit('runs', ${PASS});\n`,
  // Suite pendiente por opciones (el control por nombres no la ve) y sin pruebas adentro.
  'tests/unit/suite-todo.test.ts': HEADER + `describe('group', { todo: true });\nit('runs', ${PASS});\n`,
  // Un describe anidado sin nada salteado: base de los filtros con -t.
  'tests/unit/nested-plain.test.ts':
    HEADER + `describe('outer', () => {\n  it('runs', ${PASS});\n  it('other', ${PASS});\n});\n`,
  'tests/unit/second-plain.test.ts': HEADER + `it('elsewhere', ${PASS});\n`,
  'tests/unit/fails.test.ts': HEADER + "it.fails('is expected to fail', () => {\n  expect(1).toBe(2);\n});\n",
  'tests/unit/before-all.test.ts':
    HEADER +
    "describe('group', () => {\n  beforeAll(() => {\n    throw new Error('setup broke');\n  });\n" +
    `  it('copies', ${PASS});\n});\n`,
  // Type test legítimo: expectTypeOf es la API de Vitest para pruebas de tipos.
  'tests/unit/type-only.test.ts':
    HEADER + "it('narrows the type', () => {\n  expectTypeOf<'a'>().toEqualTypeOf<'a'>();\n});\n",
  // Mismo patrón que fc.assert(fc.property(...)) de fast-check (015 FR-012): un verificador que lanza ante un
  // contraejemplo, sin pasar por expect.
  'tests/unit/property-like.test.ts':
    HEADER +
    'const holds = (check: (n: number) => boolean): void => {\n' +
    "  for (let n = 0; n < 10; n += 1) {\n    if (!check(n)) {\n      throw new Error('counterexample');\n    }\n  }\n};\n\n" +
    "it('adds zero', () => {\n  holds((n) => n + 0 === n);\n});\n",
  // Benchmark con la API de Vitest 5 (bench del contexto de la prueba; ya no es un export de 'vitest').
  'tests/bench/sum.bench.ts':
    "import { test } from 'vitest';\n\ntest('sums', async ({ bench }) => {\n  await bench('sum', () => {\n" +
    '    let total = 0;\n    for (let i = 0; i < 10; i += 1) {\n      total += i;\n    }\n    return total;\n' +
    '  }).run({ iterations: 2, time: 0, warmupIterations: 0, warmupTime: 0 });\n});\n',
};

let root = '';

function vitest(args: readonly string[]): { status: number | null; output: string } {
  const result = spawnSync(process.execPath, [VITEST, ...args], { cwd: root, encoding: 'utf8', timeout: RUN_TIMEOUT_MS });
  return { status: result.status, output: `${result.stdout}\n${result.stderr}` };
}

// Corre scripts/vitest-project.ts como lo corre `make`, para probar los argumentos que arma y no una copia a mano.
function projectScript(args: readonly string[]): { status: number | null; output: string } {
  const result = spawnSync(process.execPath, [PROJECT_SCRIPT, ...args], {
    cwd: root,
    encoding: 'utf8',
    timeout: RUN_TIMEOUT_MS,
  });
  return { status: result.status, output: `${result.stdout}\n${result.stderr}` };
}

const unit = (args: readonly string[]): { status: number | null; output: string } =>
  vitest(['run', '--project', 'unit', ...args]);

beforeAll(() => {
  root = makeTree(TESTS);
  for (const file of CONFIG_FILES) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    copyFileSync(join(REPO_ROOT, file), join(root, file));
  }
  symlinkSync(join(REPO_ROOT, 'node_modules'), join(root, 'node_modules'));
});

afterAll(removeTrees);

describe('the skipped-tests reporter on skip forms not covered before', () => {
  it.each([
    ['nested-skip', 'outer > inner > copies'],
    ['each-skip', 'copies 1'],
    ['run-if', 'copies'],
    ['suite-option', 'group > copies'],
  ])(
    'fails tests/unit/%s.test.ts and names %j',
    (name, testName) => {
      const run = unit([`tests/unit/${name}.test.ts`]);

      expect(run.output).toContain(`tests/unit/${name}.test.ts > ${testName}`);
      expect(run.status).not.toBe(0);
    },
    RUN_TIMEOUT_MS,
  );

  it(
    'fails a run with a suite left pending by its options',
    () => {
      expect(unit(['tests/unit/suite-todo.test.ts']).status).not.toBe(0);
    },
    RUN_TIMEOUT_MS,
  );

  it(
    'still counts a nested describe.skip whose full name matches -t',
    () => {
      expect(unit(['tests/unit/nested-skip.test.ts', '-t', 'inner']).status).not.toBe(0);
    },
    RUN_TIMEOUT_MS,
  );
});

describe('the skipped-tests reporter on legitimate runs', () => {
  it.each([
    ['outer > runs'],
    ['^outer > runs$'],
    ['runs$'],
  ])(
    'passes when -t %j leaves out a sibling inside a nested describe',
    (pattern) => {
      const run = unit(['tests/unit/nested-plain.test.ts', '-t', pattern]);

      expect(run.output).not.toContain('salteada');
      expect(run.status).toBe(0);
    },
    RUN_TIMEOUT_MS,
  );

  it(
    'passes when -t leaves a whole file out of a two-file run',
    () => {
      const run = unit(['tests/unit/nested-plain.test.ts', 'tests/unit/second-plain.test.ts', '-t', 'elsewhere']);

      expect(run.output).not.toContain('salteada');
      expect(run.status).toBe(0);
    },
    RUN_TIMEOUT_MS,
  );

  it(
    'passes a run with it.fails',
    () => {
      expect(unit(['tests/unit/fails.test.ts']).status).toBe(0);
    },
    RUN_TIMEOUT_MS,
  );

  it(
    'reports the beforeAll error, not a skipped test, when the setup fails',
    () => {
      const run = unit(['tests/unit/before-all.test.ts']);

      expect(run.output).toContain('setup broke');
      expect(run.output).not.toContain('prueba salteada');
      expect(run.status).not.toBe(0);
    },
    RUN_TIMEOUT_MS,
  );
});

describe('Vitest on legitimate tests without expect (ESLint vitest/expect-expect requires assertions, not Vitest)', () => {
  it(
    'passes a type test written only with expectTypeOf',
    () => {
      expect(unit(['tests/unit/type-only.test.ts']).status).toBe(0);
    },
    RUN_TIMEOUT_MS,
  );

  it(
    'passes a property check that throws on a counterexample without expect (the fc.assert pattern)',
    () => {
      expect(unit(['tests/unit/property-like.test.ts']).status).toBe(0);
    },
    RUN_TIMEOUT_MS,
  );

  it(
    'passes a benchmark with the arguments that scripts/vitest-project.ts builds for the bench project',
    () => {
      const run = projectScript(['bench']);

      expect(run.output).not.toContain('No projects matched');
      expect(run.output).not.toContain('no tiene pruebas');
      expect(run.status).toBe(0);
    },
    RUN_TIMEOUT_MS,
  );

  it(
    'passes a benchmark of the bench project (its name as Vitest 5 resolves it in bench mode)',
    () => {
      const run = vitest(['bench', '--run', '--project', 'bench (bench)']);

      expect(run.output).not.toContain('assertion');
      expect(run.status).toBe(0);
    },
    RUN_TIMEOUT_MS,
  );
});
