// scripts/dev/test-tla.sh con el tla-ts instalado (015 T034, FR-043, SC-013): lo que solo tla-ts puede mostrar, en
// una sola corrida del corredor sobre un solo árbol (cada corrida de tla-ts gasta unos 6 s de CPU; el resto de las
// pruebas del corredor usan el tla falso de tla-fake.ts). Comprueba que, con las banderas del corredor, los fixtures
// dan su código (12, 11, 14 y 0), que un contador sin acción de fin da deadlock (-checkDeadlock), que una excepción en
// una acción da 14 (-strictThrows), que el mismo contador con un estado terminal escrito con process.exit() da 0, y
// que tla-ts da 0 a los cuatro modelos que no verificó (el corredor los hace fallar). También ata las salidas reales
// copiadas en tla-samples.ts: las líneas que deciden siguen apareciendo en la traza que imprime el corredor, y la
// versión de tla-ts es la de esas salidas. Aparte, una corrida corta con un presupuesto de 1 s comprueba que el
// corredor corta al tla-ts verdadero con 124.
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { REPO_ROOT, removeTrees } from './fixture-tree.ts';
import { FIXTURE_PATHS, FIXTURES, MODELS, type Run, runOnTree } from './tla-fake.ts';
import { COUNTER_MODEL, HIDING_MODELS, LONG_MODEL, TERMINATING_MODEL, THROWING_MODEL } from './tla-models.ts';
import { ASYNC_SKIPPED, DEADLOCK_REACHED, UNPLANNED, ZERO_STATES } from './tla-samples.ts';

const SCRIPT = join(REPO_ROOT, 'scripts/dev/test-tla.sh');
const DEADLOCKED = `${MODELS}/deadlocked-model.tla.ts`;
const THROWING = `${MODELS}/throwing-model.tla.ts`;
const TERMINATING = `${MODELS}/terminating-model.tla.ts`;
// Código esperado de cada fixture.
const FIXTURE_CODES = [12, 11, 14, 0] as const;
// Fallas esperadas: los cuatro modelos que tla-ts no verificó, el deadlock y la excepción.
const FAILURES = Object.keys(HIDING_MODELS).length + 2;
// Once corridas de tla de unos 6 s de CPU cada una: unos 35 s con 2 núcleos, más margen para una CI cargada. Solo
// corta lo colgado.
const RUN_TIMEOUT_MS = 150_000;
const HOOK_TIMEOUT_MS = 160_000;
// Versión de tla-ts de la que se copiaron las salidas de tla-samples.ts: si cambia, hay que volver a copiarlas.
const SAMPLED_VERSION = '0.0.22';
// Corrida con presupuesto de 1 s: cada modelo se corta a 1 s, más la gracia de 5 s de `timeout -k` si no termina con
// TERM. Este tope solo corta lo colgado.
const BUDGET_RUN_TIMEOUT_MS = 60_000;

let run: Run = { status: null, out: '' };

beforeAll(() => {
  const files: Record<string, string> = {
    ...FIXTURES,
    [DEADLOCKED]: COUNTER_MODEL,
    [THROWING]: THROWING_MODEL,
    [TERMINATING]: TERMINATING_MODEL,
  };
  for (const [path, [source]] of Object.entries(HIDING_MODELS)) {
    files[path] = source;
  }
  run = runOnTree(SCRIPT, files, { timeoutMs: RUN_TIMEOUT_MS });
}, HOOK_TIMEOUT_MS);

afterAll(removeTrees);

describe('test-tla.sh with the real tla-ts (FR-043, SC-013)', () => {
  it('runs the fixtures with their expected code', () => {
    FIXTURE_PATHS.forEach((path, i) => {
      expect(run.out).toContain(`ok: fixture ${path}: código ${String(FIXTURE_CODES[i])}`);
    });
    expect(run.out).toContain(`test-tla: ${String(Object.keys(HIDING_MODELS).length + 7)} modelo(s)`);
    expect(run.status).toBe(1);
    expect(run.out).toContain(`test-tla: FALLARON ${String(FAILURES)} control(es):`);
  });

  it('gets 11 for a counter with no end action and 0 for the same counter with a process.exit() terminal state', () => {
    expect(run.out).toContain(`modelo ${DEADLOCKED}: código de tla 11 (deadlock); esperado 0`);
    expect(run.out).toContain(DEADLOCK_REACHED);
    expect(run.out).toContain(`ok: modelo ${TERMINATING}: código 0`);
  });

  it('gets 14 for an exception inside an action, with the trace', () => {
    expect(run.out).toContain(
      `modelo ${THROWING}: código de tla 14 (assert violado o excepción en una acción); esperado 0`,
    );
    expect(run.out).toContain(UNPLANNED);
  });

  it.each(Object.keys(HIDING_MODELS))('gets 0 from tla-ts for %s and still fails it', (path) => {
    expect(run.out).toContain(`FALLA: modelo ${path}: código 0`);
    expect(run.out).not.toContain(`ok: modelo ${path}`);
  });

  it('runs the tla-ts version whose outputs tla-samples.ts copies', () => {
    expect(run.out).toContain(`por modelo, tla-ts ${SAMPLED_VERSION}\n`);
  });

  it('prints the real lines that the fake tla copies for the skipped export and the zero states', () => {
    expect(run.out).toContain(ASYNC_SKIPPED);
    expect(run.out).toContain(ZERO_STATES);
  });
});

describe('test-tla.sh stops the real tla-ts when the budget runs out (FR-043)', () => {
  it(
    'gets 124 for a model with millions of states and a budget of 1 s',
    () => {
      const huge = `${MODELS}/huge-model.tla.ts`;
      const cut = runOnTree(
        SCRIPT,
        { ...FIXTURES, [huge]: LONG_MODEL },
        { budget: '1', timeoutMs: BUDGET_RUN_TIMEOUT_MS },
      );

      expect(cut.out).toContain(`modelo ${huge}: código de tla 124 (presupuesto de 1 s agotado)`);
      expect(cut.status).toBe(1);
    },
    BUDGET_RUN_TIMEOUT_MS + 5_000,
  );
});
