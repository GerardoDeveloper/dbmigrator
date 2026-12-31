// Corredor de modelos de tla-ts (015 T034, FR-043, SC-013): scripts/dev/test-tla.sh, con el tla falso de tla-fake.ts
// (salidas reales de tla-ts 0.0.22 copiadas en tla-samples.ts): el código de tla se propaga, el presupuesto corta con
// 124, un fixture que no da lo esperado hace fallar, cada modelo corre con las cuatro banderas y fuera del árbol, la
// ubicación se valida antes de correr nada y sin modelos reales avisa que no se verificó ningún diseño. Lo que solo
// tla-ts puede mostrar (que los fixtures den su código, que un deadlock dé 11, una excepción 14 y un estado terminal
// con process.exit() 0) está en test-tla.real.test.ts, en una sola corrida de tla-ts.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { removeTrees, REPO_ROOT } from './fixture-tree.ts';
import { COUNTER_MODEL, TERMINATING_MODEL, THROWING_MODEL } from './tla-models.ts';
import {
  fakeCalls,
  FIXTURE_ANSWERS,
  FIXTURES,
  makeFakeRepo,
  MODELS,
  type Run,
  runOnTree,
  scriptOf,
  TLA_FLAGS,
} from './tla-fake.ts';
import { type FakeAnswer, SAMPLES } from './tla-samples.ts';

const VIOLATED = `${MODELS}/fixtures/invariant-violated.tla.ts`;
const HOLDS = `${MODELS}/fixtures/invariant-holds.tla.ts`;
const DEADLOCK = `${MODELS}/fixtures/deadlock.tla.ts`;
const THROW = `${MODELS}/fixtures/unexpected-throw.tla.ts`;
// Código que tiene que devolver cada fixture negativo: si devuelve 0, el corredor dejó de detectar ese caso.
const NEGATIVE_FIXTURES: readonly (readonly [string, number])[] = [
  [VIOLATED, 12],
  [DEADLOCK, 11],
  [THROW, 14],
];
// Tope de cada corrida del script: el falso responde en lo que tarda Node en arrancar; check-tla-shape.ts carga
// TypeScript una vez. Solo corta lo colgado.
const RUN_TIMEOUT_MS = 20_000;
const HOLDS_SOURCE = FIXTURES[HOLDS] ?? '';

// Modelo sin violaciones, con la cabecera que exige el corredor.
const GOOD_MODEL =
  '// Modelo de prueba (FR-043).\nlet n: 0 | 1 = 0;\nexport const flip = (): void => {\n  n = n === 0 ? 1 : 0;\n};\nexport const bounded = (): boolean => n <= 1;\n';
// Modelo con un invariante que se viola en el primer paso.
const BAD_MODEL =
  '// Modelo de prueba (FR-043).\nlet n: 0 | 1 = 0;\nexport const flip = (): void => {\n  n = 1;\n};\nexport const zero = (): boolean => n === 0;\n';
// Modelos reales que fallan en el caso de propagación: bad, broken, deadlocked y throwing.
const FAILING_MODELS = 4;
// Modelo que tla-ts no puede leer (error de sintaxis): tla devuelve 255.
const BROKEN_MODEL = '// Modelo de prueba (FR-043).\nexport const flip = (: void => {\n';
// Seis contadores de 0 a 9: un millón de estados para tla-ts, mucho más que un presupuesto de 1 s. El falso lo
// representa con una corrida que no termina (SAMPLES.running).
const HUGE_MODEL = [
  '// Modelo de prueba (FR-043).',
  'const c = { a: 0, b: 0, d: 0, e: 0, f: 0, g: 0 };',
  "type K = 'a' | 'b' | 'd' | 'e' | 'f' | 'g';",
  'export const inc = (k: K): void => {',
  '  if (c[k] >= 9) return;',
  '  c[k] += 1;',
  '};',
  'export const ok = (): boolean => c.a >= 0;',
  '',
].join('\n');

let repo = '';

// Corre el corredor de un repositorio falso nuevo sobre `files`; `answers` se suma a las de los fixtures.
function runScript(
  files: Readonly<Record<string, string>>,
  budget?: string,
  answers: Readonly<Record<string, FakeAnswer>> = {},
): Run & { readonly root: string } {
  repo = makeFakeRepo({ ...FIXTURE_ANSWERS, ...answers });
  return runOnTree(scriptOf(repo), files, { budget, timeoutMs: RUN_TIMEOUT_MS });
}

afterEach(removeTrees);

describe('test-tla.sh runs the fixtures as a negative test (SC-013)', () => {
  it('passes with only the fixtures, ignores node_modules and nested worktrees, accepts the README and warns', () => {
    // Los modelos de node_modules y de .claude/worktrees darían «modelo fuera de» si no se ignoraran.
    const run = runScript({
      ...FIXTURES,
      [`${MODELS}/README.md`]: '# Modelos\n',
      'node_modules/pkg/x.tla.ts': GOOD_MODEL,
      '.claude/worktrees/other/src/backend/lib/x.tla.ts': GOOD_MODEL,
    });

    expect(run.status).toBe(0);
    for (const [path, code] of NEGATIVE_FIXTURES) {
      expect(run.out).toContain(`ok: fixture ${path}: código ${String(code)}`);
    }
    expect(run.out).toContain(`ok: fixture ${HOLDS}: código 0`);
    expect(run.out).toContain('test-tla: 4 modelo(s)');
    expect(run.out).toMatch(/AVISO: test-tla: no hay modelos reales.*no se verificó ningún diseño/u);
  });

  it('runs each model once, with exactly the four flags and outside the tree and the repository', () => {
    const run = runScript(FIXTURES);

    expect(run.status).toBe(0);
    const calls = fakeCalls(repo);
    expect(calls.map((call) => call.argv[0]).sort()).toEqual(
      Object.keys(FIXTURES)
        .map((path) => join(run.root, path))
        .sort(),
    );
    for (const call of calls) {
      // Sin -continue ni -deadlock (FR-043): la lista entera, en orden.
      expect(call.argv.slice(1)).toEqual([...TLA_FLAGS]);
      expect(call.cwd.startsWith(`${run.root}/`)).toBe(false);
      expect(call.cwd.startsWith(`${repo}/`)).toBe(false);
    }
  });

  it.each([VIOLATED, DEADLOCK, THROW, HOLDS])('fails when the fixture %s is missing', (missing) => {
    const run = runScript(Object.fromEntries(Object.entries(FIXTURES).filter(([path]) => path !== missing)));

    expect(run.status).toBe(1);
    expect(run.out).toContain(`falta el fixture ${missing}`);
    expect(run.out).not.toContain('modelo(s), presupuesto');
  });
});

describe('test-tla.sh propagates the code of every model', () => {
  it('fails and prints the tla code of each failing model and of each negative fixture that stops returning its code', () => {
    // Un solo árbol para no repetir las corridas de los fixtures: cada fixture negativo lleva adentro el modelo
    // correcto (tla devuelve 0 y su prueba negativa tiene que fallar) y cada modelo real falla por su causa. El total
    // de controles fallidos prueba que cada falla cuenta por sí sola, no solo que se imprime.
    const swapped = Object.fromEntries(NEGATIVE_FIXTURES.map(([path]) => [path, HOLDS_SOURCE]));
    const run = runScript(
      {
        ...FIXTURES,
        ...swapped,
        [`${MODELS}/good-model.tla.ts`]: GOOD_MODEL,
        [`${MODELS}/bad-model.tla.ts`]: BAD_MODEL,
        [`${MODELS}/broken-model.tla.ts`]: BROKEN_MODEL,
        [`${MODELS}/deadlocked-model.tla.ts`]: COUNTER_MODEL,
        [`${MODELS}/throwing-model.tla.ts`]: THROWING_MODEL,
      },
      undefined,
      {
        ...Object.fromEntries(
          NEGATIVE_FIXTURES.map(([path]) => [path.slice(path.lastIndexOf('/') + 1), SAMPLES.holds]),
        ),
        'good-model.tla.ts': SAMPLES.holds,
        'bad-model.tla.ts': SAMPLES.invariantZero,
        'broken-model.tla.ts': SAMPLES.syntaxError,
        'deadlocked-model.tla.ts': SAMPLES.counterDeadlock,
        'throwing-model.tla.ts': SAMPLES.throwsUnplanned,
      },
    );

    expect(run.status).toBe(1);
    expect(run.out).toContain(`test-tla: FALLARON ${String(NEGATIVE_FIXTURES.length + FAILING_MODELS)} control(es):`);
    for (const [path, code] of NEGATIVE_FIXTURES) {
      expect(run.out).toContain(`FALLA: fixture ${path}: código 0`);
      expect(run.out).toContain(
        `fixture ${path}: código de tla 0 (sin contraejemplo en el dominio acotado); esperado ${String(code)}`,
      );
    }
    expect(run.out).toContain(`ok: fixture ${HOLDS}: código 0`);
    expect(run.out).toContain(`ok: modelo ${MODELS}/good-model.tla.ts: código 0`);
    expect(run.out).toContain(`modelo ${MODELS}/bad-model.tla.ts: código de tla 12 (invariante violado); esperado 0`);
    expect(run.out).toContain(`modelo ${MODELS}/broken-model.tla.ts: código de tla 255`);
    expect(run.out).toContain(`modelo ${MODELS}/deadlocked-model.tla.ts: código de tla 11 (deadlock); esperado 0`);
    expect(run.out).toContain(
      `modelo ${MODELS}/throwing-model.tla.ts: código de tla 14 (assert violado o excepción en una acción); esperado 0`,
    );
    // La traza del contraejemplo llega a la salida, para leerla estado por estado.
    expect(run.out).toContain('Invariant zero is violated');
    expect(run.out).toContain('Deadlock reached');
    expect(run.out).toContain('unplanned');
    expect(run.out).not.toContain('AVISO: test-tla: no hay modelos reales');
  });

  it('reports the real models that pass without the warning, with a terminal state written with process.exit()', () => {
    const run = runScript(
      {
        ...FIXTURES,
        [`${MODELS}/good-model.tla.ts`]: GOOD_MODEL,
        [`${MODELS}/terminating-model.tla.ts`]: TERMINATING_MODEL,
      },
      undefined,
      { 'good-model.tla.ts': SAMPLES.holds, 'terminating-model.tla.ts': SAMPLES.holds },
    );

    expect(run.status).toBe(0);
    expect(run.out).toContain(`ok: modelo ${MODELS}/terminating-model.tla.ts: código 0`);
    expect(run.out).toContain('test-tla: 2 modelo(s) real(es) sin contraejemplo');
    expect(run.out).not.toContain('AVISO');
  });
});

describe('test-tla.sh enforces the time budget', () => {
  it('stops a model that exceeds its budget with code 124', () => {
    const run = runScript({ ...FIXTURES, [`${MODELS}/huge-model.tla.ts`]: HUGE_MODEL }, '1', {
      'huge-model.tla.ts': SAMPLES.running,
    });

    expect(run.status).toBe(1);
    expect(run.out).toContain(`modelo ${MODELS}/huge-model.tla.ts: código de tla 124 (presupuesto de 1 s agotado)`);
  });

  it.each(['61', '0', '-1', '1.5', 'abc', ''])('rejects a budget of %j: the 60 s cap is fixed', (budget) => {
    const run = runScript(FIXTURES, budget);

    expect(run.status).toBe(2);
    expect(run.out).toContain('DBM_TLA_BUDGET_SECONDS');
  });
});

describe('test-tla.sh only accepts models in their folder and with their name', () => {
  it.each([
    [`${MODELS}/Ledger.tla.ts`, 'no es <tema>.tla.ts'],
    [`${MODELS}/ledger.ts`, 'no es <tema>.tla.ts'],
    [`${MODELS}/ledger_model.tla.ts`, 'no es <tema>.tla.ts'],
    [`${MODELS}/nested/ledger.tla.ts`, 'no es <tema>.tla.ts'],
    [`${MODELS}/fixtures/other.tla.ts`, 'no es <tema>.tla.ts'],
    ['src/backend/lib/ledger.tla.ts', 'modelo fuera de'],
    ['tests/unit/ledger.tla.ts', 'modelo fuera de'],
    ['src/backend/lib/Ledger.TLA.ts', 'modelo fuera de'],
  ])('rejects %s before running tla', (path, message) => {
    const run = runScript({ ...FIXTURES, [path]: GOOD_MODEL });

    expect(run.status).toBe(1);
    expect(run.out).toContain(message);
    expect(run.out).not.toContain('modelo(s), presupuesto');
  });

  it('rejects a model whose header cites no FR or NC', () => {
    const run = runScript({ ...FIXTURES, [`${MODELS}/ledger.tla.ts`]: GOOD_MODEL.replace(' (FR-043)', '') });

    expect(run.status).toBe(1);
    expect(run.out).toContain(`${MODELS}/ledger.tla.ts: la cabecera`);
  });

  it('fails without the models folder', () => {
    const run = runScript({ 'package.json': '{}\n' });

    expect(run.status).toBe(1);
    expect(run.out).toContain(`falta la carpeta ${MODELS}/`);
  });
});

describe('make test-tla is wired into make verify', () => {
  it('runs from the npm script, the Makefile and verify.sh', () => {
    const pkg = JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf8')) as {
      scripts: Record<string, string>;
    };
    const makefile = readFileSync(join(REPO_ROOT, 'Makefile'), 'utf8');
    const verify = readFileSync(join(REPO_ROOT, 'scripts/dev/verify.sh'), 'utf8');

    expect(pkg.scripts['test:tla']).toBe('bash scripts/dev/test-tla.sh');
    expect(makefile).toMatch(/^test-tla:\n\t@bash scripts\/dev\/npm-run\.sh test:tla$/mu);
    expect(verify).toMatch(/^ {2}step "[^"]*make test-tla[^"]*" bash scripts\/dev\/test-tla\.sh$/mu);
  });
});
