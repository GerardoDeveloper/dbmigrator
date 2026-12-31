// Pruebas adversariales de scripts/dev/test-tla.sh (015 T034, FR-043, SC-013, NC-015.11). Pregunta: ¿puede
// `make test-tla` dar verde sin haber verificado un modelo, o esconder un contraejemplo? Cada modelo de abajo tiene un
// contraejemplo (o no verifica nada) y tla-ts 0.0.22 lo devuelve con código 0: o avisa en la salida que no llamó a una
// exportación («tla-ts calls no …»), o no explora ningún estado, o no tiene nada exportado que llamar, o ignora en
// silencio un invariante con parámetros. El corredor solo mira el código de salida, así que esos modelos tienen que
// fallar por el corredor. Acá corren con el tla falso (tla-fake.ts), que devuelve el 0 y la salida real de tla-ts para
// cada uno; test-tla.real.test.ts corre los mismos modelos con el tla de verdad y comprueba que tla-ts les da 0.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { makeTree, removeTrees } from './fixture-tree.ts';
import {
  FIXTURE_ANSWERS,
  FIXTURE_PATHS,
  FIXTURES,
  makeFakeRepo,
  MODELS,
  runOnTree,
  scriptOf,
  stopWithSignal,
} from './tla-fake.ts';
import { HIDING_MODELS, LONG_MODEL } from './tla-models.ts';
import { type FakeAnswer, SAMPLES } from './tla-samples.ts';

const RUN_TIMEOUT_MS = 20_000;
// Respuestas del tla falso: los fixtures con su salida real y cada modelo con la suya, todas con código 0 salvo las
// negativas de los fixtures.
const ANSWERS: Readonly<Record<string, FakeAnswer>> = {
  ...FIXTURE_ANSWERS,
  'param-invariant.tla.ts': SAMPLES.paramInvariant,
  'async-invariant.tla.ts': SAMPLES.asyncInvariant,
  'no-initial-state.tla.ts': SAMPLES.noInitialState,
  'no-exports.tla.ts': SAMPLES.noExports,
  'long-model.tla.ts': SAMPLES.running,
};

let hidden = { status: null as number | null, out: '' };

beforeAll(() => {
  const files: Record<string, string> = { ...FIXTURES };
  for (const [path, [source]] of Object.entries(HIDING_MODELS)) {
    files[path] = source;
  }
  hidden = runOnTree(scriptOf(makeFakeRepo(ANSWERS)), files, { timeoutMs: RUN_TIMEOUT_MS });
});

afterAll(removeTrees);

describe('test-tla.sh does not pass a model that tla-ts did not really check (FR-043, SC-013)', () => {
  it('fails the run that carries the models below', () => {
    // Control: los fixtures siguen dando su código, así que la falla es de los modelos y no del entorno.
    for (const path of FIXTURE_PATHS) {
      expect(hidden.out).toContain(`ok: fixture ${path}`);
    }
    expect(hidden.status).toBe(1);
  });

  it.each(Object.entries(HIDING_MODELS).map(([path, [, why]]) => ({ path, why })))(
    'reports $path as a failure: $why',
    ({ path }) => {
      expect(hidden.out).toContain(`FALLA: modelo ${path}: código 0`);
      expect(hidden.out).not.toContain(`ok: modelo ${path}`);
    },
  );
});

describe('test-tla.sh leaves no tla process behind when it is stopped', () => {
  it('kills its running tla children when it gets SIGTERM', () => {
    const root = makeTree({ ...FIXTURES, [`${MODELS}/long-model.tla.ts`]: LONG_MODEL });

    expect(stopWithSignal(scriptOf(makeFakeRepo(ANSWERS)), root, 'TERM')).toMatch(/ left=0$/u);
  });
});
