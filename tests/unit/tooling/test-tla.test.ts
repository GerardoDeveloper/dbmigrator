// Corredor de modelos de tla-ts (015 T034, FR-043, SC-013): scripts/dev/test-tla.sh. Cada caso arma un árbol temporal
// con los fixtures reales del repositorio y corre el script con el tla-ts instalado: el código de tla se propaga, el
// presupuesto corta con 124, un fixture que no da lo esperado hace fallar, la ubicación se valida antes de correr nada
// y sin modelos reales avisa que no se verificó ningún diseño. Las corridas de tla tardan unos segundos cada una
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
// Tope de cada corrida del script y de cada caso: varias corridas de tla de unos 5 s, en paralelo, en una CI de 2 núcleos.
const RUN_TIMEOUT_MS = 100_000;
const CASE_TIMEOUT_MS = 120_000;

const fixture = (path: string): string => readFileSync(join(REPO_ROOT, path), 'utf8');
const FIXTURES = { [VIOLATED]: fixture(VIOLATED), [HOLDS]: fixture(HOLDS) };

// Modelo sin violaciones, con la cabecera que exige el corredor.
const GOOD_MODEL =
  '// Modelo de prueba (FR-043).\nlet n: 0 | 1 = 0;\nexport const flip = (): void => {\n  n = n === 0 ? 1 : 0;\n};\nexport const bounded = (): boolean => n <= 1;\n';
// Modelo con un invariante que se viola en el primer paso.
const BAD_MODEL =
  '// Modelo de prueba (FR-043).\nlet n: 0 | 1 = 0;\nexport const flip = (): void => {\n  n = 1;\n};\nexport const zero = (): boolean => n === 0;\n';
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
    'passes with only the fixtures and warns that no design was verified',
    () => {
      const run = runScript(FIXTURES);

      expect(run.status).toBe(0);
      expect(run.out).toContain(`ok: fixture ${VIOLATED}: código 12`);
      expect(run.out).toContain(`ok: fixture ${HOLDS}: código 0`);
      expect(run.out).toMatch(/AVISO: test-tla: no hay modelos reales.*no se verificó ningún diseño/u);
    },
    CASE_TIMEOUT_MS,
  );

  it(
    'fails when the violated fixture stops returning 12',
    () => {
      // El fixture «violado» con el modelo correcto adentro: tla devuelve 0 y la prueba negativa tiene que fallar.
      const run = runScript({ ...FIXTURES, [VIOLATED]: FIXTURES[HOLDS] });

      expect(run.status).toBe(1);
      expect(run.out).toContain(`FALLA: fixture ${VIOLATED}: código 0`);
      expect(run.out).toContain('esperado 12');
    },
    CASE_TIMEOUT_MS,
  );

  it('fails when a fixture is missing', () => {
    const run = runScript({ [HOLDS]: FIXTURES[HOLDS] });

    expect(run.status).toBe(1);
    expect(run.out).toContain(`falta el fixture ${VIOLATED}`);
  });
});

describe('test-tla.sh propagates the code of every model', () => {
  it(
    'fails and prints the tla code of each failing model, and keeps the passing one',
    () => {
      const run = runScript({
        ...FIXTURES,
        [`${MODELS}/good-model.tla.ts`]: GOOD_MODEL,
        [`${MODELS}/bad-model.tla.ts`]: BAD_MODEL,
        [`${MODELS}/broken-model.tla.ts`]: BROKEN_MODEL,
      });

      expect(run.status).toBe(1);
      expect(run.out).toContain(`ok: modelo ${MODELS}/good-model.tla.ts: código 0`);
      expect(run.out).toContain(`modelo ${MODELS}/bad-model.tla.ts: código de tla 12 (invariante violado); esperado 0`);
      expect(run.out).toContain(`modelo ${MODELS}/broken-model.tla.ts: código de tla 255`);
      // La traza del contraejemplo llega a la salida, para leerla estado por estado.
      expect(run.out).toContain('Invariant zero is violated');
      expect(run.out).not.toContain('AVISO: test-tla: no hay modelos reales');
    },
    CASE_TIMEOUT_MS,
  );

  it(
    'reports the real models that pass without the warning',
    () => {
      const run = runScript({ ...FIXTURES, [`${MODELS}/good-model.tla.ts`]: GOOD_MODEL });

      expect(run.status).toBe(0);
      expect(run.out).toContain('test-tla: 1 modelo(s) real(es) sin contraejemplo');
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

  it(
    'ignores models inside node_modules and nested worktrees, and accepts the README',
    () => {
      const run = runScript({
        ...FIXTURES,
        [`${MODELS}/README.md`]: '# Modelos\n',
        'node_modules/pkg/x.tla.ts': GOOD_MODEL,
        '.claude/worktrees/other/src/backend/lib/x.tla.ts': GOOD_MODEL,
      });

      expect(run.status).toBe(0);
    },
    CASE_TIMEOUT_MS,
  );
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
