// Señales en scripts/dev/test-tla.sh (015 T034, FR-043): con TERM, INT o HUP el corredor detiene sus corridas de tla y
// sale con 128 + número de la señal, distinto de 0. Complementa la prueba adversarial de SIGTERM (que solo cuenta los
// procesos) con el código de salida y con las otras dos señales. Corre con el tla falso (tla-fake.ts): el modelo largo
// es una corrida que no termina hasta recibir la señal, como tla-ts explorando millones de estados.
import { afterAll, describe, expect, it } from 'vitest';

import { makeTree, removeTrees } from './fixture-tree.ts';
import { FIXTURE_ANSWERS, FIXTURES, makeFakeRepo, MODELS, scriptOf, stopWithSignal } from './tla-fake.ts';
import { LONG_MODEL } from './tla-models.ts';
import { SAMPLES } from './tla-samples.ts';

afterAll(removeTrees);

describe('test-tla.sh stops its tla runs and fails when it gets a signal', () => {
  it.each([
    ['TERM', 143],
    ['INT', 130],
    ['HUP', 129],
  ])('on SIG%s exits with %i and leaves no tla process', (signal, code) => {
    const repo = makeFakeRepo({
      ...FIXTURE_ANSWERS,
      'long-model.tla.ts': SAMPLES.running,
    });
    const root = makeTree({ ...FIXTURES, [`${MODELS}/long-model.tla.ts`]: LONG_MODEL });

    expect(stopWithSignal(scriptOf(repo), root, signal)).toMatch(
      new RegExp(`^seen=[1-9][0-9]* code=${String(code)} left=0$`, 'u'),
    );
  });
});
