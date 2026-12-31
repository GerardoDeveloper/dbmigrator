// Corredor de modelos de tla-ts (015 T034, FR-043, SC-013): scripts/dev/test-tla.sh. Cada caso arma un árbol temporal
// con los fixtures reales del repositorio y corre el script con el tla-ts instalado: el código de tla se propaga, el
// presupuesto corta con 124, un fixture que no da lo esperado hace fallar, un deadlock da 11 y una excepción en una
// acción da 14 (las banderas -checkDeadlock y -strictThrows), un estado terminal escrito con process.exit() da 0, la
// ubicación se valida antes de correr nada y sin modelos reales avisa que no se verificó ningún diseño. Para no sumar
// corridas, los casos independientes que corren tla comparten un árbol (cada modelo es una corrida aparte del script). Las corridas de tla tardan unos segundos cada una
// (tla-ts prepara su runtime en cada arranque con Node 24), por eso el tope por caso es amplio.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { runBounded } from '../../support/bounded-spawn.ts';
import { makeTree, removeTrees, REPO_ROOT } from './fixture-tree.ts';

const SCRIPT = join(REPO_ROOT, 'scripts/dev/test-tla.sh');
const MODELS = 'src/backend/tla-tsTest';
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
// Tope de cada corrida del script y de cada caso: varias corridas de tla de unos 5 s, en paralelo, en una CI de 2 núcleos.
const RUN_TIMEOUT_MS = 100_000;
const CASE_TIMEOUT_MS = 120_000;

const fixture = (path: string): string => readFileSync(join(REPO_ROOT, path), 'utf8');
const FIXTURES: Readonly<Record<string, string>> = Object.fromEntries(
  [VIOLATED, DEADLOCK, THROW, HOLDS].map((path) => [path, fixture(path)]),
);
const HOLDS_SOURCE = fixture(HOLDS);

// Modelo sin violaciones, con la cabecera que exige el corredor.
const GOOD_MODEL =
  '// Modelo de prueba (FR-043).\nlet n: 0 | 1 = 0;\nexport const flip = (): void => {\n  n = n === 0 ? 1 : 0;\n};\nexport const bounded = (): boolean => n <= 1;\n';
// Modelo con un invariante que se viola en el primer paso.
const BAD_MODEL =
  '// Modelo de prueba (FR-043).\nlet n: 0 | 1 = 0;\nexport const flip = (): void => {\n  n = 1;\n};\nexport const zero = (): boolean => n === 0;\n';
// Contador que llega a 2 y ahí ninguna acción cambia nada: sin una acción de fin es un deadlock (11).
const COUNTER_MODEL =
  '// Modelo de prueba (FR-043).\nlet n = 0;\nexport const inc = (): void => {\n  if (n >= 2) return;\n  n += 1;\n};\nexport const bounded = (): boolean => n <= 2;\n';
// El mismo contador con su estado terminal legítimo: una acción que, al llegar a 2, solo llama a process.exit().
const TERMINATING_MODEL = `${COUNTER_MODEL}export const finish = (): void => {\n  if (n < 2) return;\n  process.exit();\n};\n`;
// Modelo cuya acción lanza en un estado alcanzable y vuelve al inicio con reset: sin deadlock, -strictThrows da 14.
const THROWING_MODEL =
  "// Modelo de prueba (FR-043).\nlet n = 0;\nexport const inc = (): void => {\n  if (n === 1) throw new Error('unplanned');\n  n += 1;\n};\nexport const reset = (): void => {\n  if (n === 0) return;\n  n = 0;\n};\n";
// Modelos reales que fallan en el caso de propagación: bad, broken, deadlocked y throwing.
const FAILING_MODELS = 4;
// Modelo que tla-ts no puede leer (error de sintaxis): tla devuelve 255.
const BROKEN_MODEL = '// Modelo de prueba (FR-043).\nexport const flip = (: void => {\n';
// Seis contadores de 0 a 9: un millón de estados, mucho más que un presupuesto de 1 s.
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

interface Run {
  readonly status: number | null;
  readonly out: string;
}

function runScript(files: Readonly<Record<string, string>>, budget?: string): Run {
  const root = makeTree(files);
  // Entorno mínimo y propio (L-021): solo PATH y HOME, más el presupuesto si el caso lo pide.
  const env: NodeJS.ProcessEnv = { PATH: process.env['PATH'] ?? '/usr/bin:/bin', HOME: root };
  if (budget !== undefined) {
    env['DBM_TLA_BUDGET_SECONDS'] = budget;
  }
  const result = runBounded('bash', [SCRIPT, root], { cwd: root, env, timeoutMs: RUN_TIMEOUT_MS });
  return { status: result.status, out: `${result.stdout}\n${result.stderr}` };
}

afterEach(removeTrees);

describe('test-tla.sh runs the fixtures as a negative test (SC-013)', () => {
  it(
    'passes with only the fixtures, ignores node_modules and nested worktrees, accepts the README and warns',
    () => {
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
    },
    CASE_TIMEOUT_MS,
  );

  it.each([VIOLATED, DEADLOCK, THROW, HOLDS])('fails when the fixture %s is missing', (missing) => {
    const run = runScript(Object.fromEntries(Object.entries(FIXTURES).filter(([path]) => path !== missing)));

    expect(run.status).toBe(1);
    expect(run.out).toContain(`falta el fixture ${missing}`);
    expect(run.out).not.toContain('modelo(s), presupuesto');
  });
});

describe('test-tla.sh propagates the code of every model', () => {
  it(
    'fails and prints the tla code of each failing model and of each negative fixture that stops returning its code',
    () => {
      // Un solo árbol para no repetir las corridas de los fixtures: cada fixture negativo lleva adentro el modelo
      // correcto (tla devuelve 0 y su prueba negativa tiene que fallar) y cada modelo real falla por su causa. El total
      // de controles fallidos prueba que cada falla cuenta por sí sola, no solo que se imprime.
      const swapped = Object.fromEntries(NEGATIVE_FIXTURES.map(([path]) => [path, HOLDS_SOURCE]));
      const run = runScript({
        ...FIXTURES,
        ...swapped,
        [`${MODELS}/good-model.tla.ts`]: GOOD_MODEL,
        [`${MODELS}/bad-model.tla.ts`]: BAD_MODEL,
        [`${MODELS}/broken-model.tla.ts`]: BROKEN_MODEL,
        [`${MODELS}/deadlocked-model.tla.ts`]: COUNTER_MODEL,
        [`${MODELS}/throwing-model.tla.ts`]: THROWING_MODEL,
      });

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
    },
    CASE_TIMEOUT_MS,
  );

  it(
    'reports the real models that pass without the warning, with a terminal state written with process.exit()',
    () => {
      const run = runScript({
        ...FIXTURES,
        [`${MODELS}/good-model.tla.ts`]: GOOD_MODEL,
        [`${MODELS}/terminating-model.tla.ts`]: TERMINATING_MODEL,
      });

      expect(run.status).toBe(0);
      expect(run.out).toContain(`ok: modelo ${MODELS}/terminating-model.tla.ts: código 0`);
      expect(run.out).toContain('test-tla: 2 modelo(s) real(es) sin contraejemplo');
      expect(run.out).not.toContain('AVISO');
    },
    CASE_TIMEOUT_MS,
  );
});

describe('test-tla.sh enforces the time budget', () => {
  it(
    'stops a model that exceeds its budget with code 124',
    () => {
      const run = runScript({ ...FIXTURES, [`${MODELS}/huge-model.tla.ts`]: HUGE_MODEL }, '1');

      expect(run.status).toBe(1);
      expect(run.out).toContain(`modelo ${MODELS}/huge-model.tla.ts: código de tla 124 (presupuesto de 1 s agotado)`);
    },
    CASE_TIMEOUT_MS,
  );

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
