// Pruebas adversariales de scripts/dev/test-tla.sh (015 T034, FR-043, SC-013, NC-015.11). Pregunta: ¿puede
// `make test-tla` dar verde sin haber verificado un modelo, o esconder un contraejemplo? Cada modelo de abajo tiene un
// contraejemplo (o no verifica nada) y tla-ts 0.0.22 lo devuelve con código 0: o avisa en la salida que no llamó a una
// exportación («tla-ts calls no …»), o no explora ningún estado, o no tiene nada exportado que llamar, o ignora en
// silencio un invariante con parámetros. El corredor solo mira el código de salida, así que esos modelos tienen que fallar por
// el corredor. Todos van en un solo árbol para correr los fixtures una sola vez (cada corrida de tla tarda unos 3,5 s).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { runBounded } from '../../support/bounded-spawn.ts';
import { makeTree, removeTrees, REPO_ROOT } from './fixture-tree.ts';

const SCRIPT = join(REPO_ROOT, 'scripts/dev/test-tla.sh');
const MODELS = 'src/backend/tla-tsTest';
const FIXTURE_PATHS = ['invariant-violated', 'deadlock', 'unexpected-throw', 'invariant-holds'].map(
  (name) => `${MODELS}/fixtures/${name}.tla.ts`,
);
const FIXTURES: Readonly<Record<string, string>> = Object.fromEntries(
  FIXTURE_PATHS.map((path) => [path, readFileSync(join(REPO_ROOT, path), 'utf8')]),
);
// Tope de la corrida y de cada caso: ocho corridas de tla de unos 4 s, en paralelo, en una CI de 2 núcleos.
const RUN_TIMEOUT_MS = 100_000;
const CASE_TIMEOUT_MS = 120_000;

const HEADER = '// Modelo de prueba adversarial (FR-043).\n';
// Invariante por trabajador, con un parámetro de tipo literal: tla-ts no lo trata como invariante y no lo evalúa
// nunca, sin ningún aviso. El invariante es falso en el estado inicial.
const PARAM_INVARIANT = `${HEADER}type W = 'a' | 'b';
const step: Record<W, 0 | 1> = { a: 0, b: 0 };
export const flip = (w: W): void => {
  step[w] = step[w] === 0 ? 1 : 0;
};
export const neverHolds = (w: W): boolean => step[w] === 2;
`;
// Único invariante escrito como async: tla-ts avisa «tla-ts calls no zero: it is async» y no lo evalúa.
const ASYNC_INVARIANT = `${HEADER}let n: 0 | 1 = 0;
export const flip = (): void => {
  n = n === 0 ? 1 : 0;
};
export const zero = async (): Promise<boolean> => n === 0;
`;
// Un process.exit() de nivel superior con una guarda que, por error, descarta el único estado inicial: tla-ts explora
// 0 estados («0 distinct states found») y devuelve 0 sin haber evaluado nada.
const NO_INITIAL_STATE = `${HEADER}let n: 0 | 1 = 0;
if (n === 0) process.exit();
export const flip = (): void => {
  n = 1;
};
export const zero = (): boolean => n === 0;
`;
// Se olvidó export en todo: tla-ts no tiene acciones ni invariantes que llamar y devuelve 0.
const NO_EXPORTS = `${HEADER}let n: 0 | 1 = 0;
const flip = (): void => {
  n = 1;
};
const zero = (): boolean => n === 0;
void flip;
void zero;
`;

// Modelo -> por qué tiene que fallar.
const HIDING_MODELS: Readonly<Record<string, readonly [string, string]>> = {
  [`${MODELS}/param-invariant.tla.ts`]: [PARAM_INVARIANT, 'invariant with a parameter is never evaluated'],
  [`${MODELS}/async-invariant.tla.ts`]: [ASYNC_INVARIANT, 'async invariant is skipped («tla-ts calls no»)'],
  [`${MODELS}/no-initial-state.tla.ts`]: [NO_INITIAL_STATE, 'zero states explored'],
  [`${MODELS}/no-exports.tla.ts`]: [NO_EXPORTS, 'nothing exported, nothing checked'],
};

// Tres contadores de 0 a 199 con acciones distintas (sin simetría que los reduzca): ocho millones de estados, para tener
// a tla corriendo cuando llega la señal.
const LONG_MODEL = `${HEADER}let a = 0;
let b = 0;
let c = 0;
export const incA = (): void => {
  if (a < 199) a += 1;
};
export const incB = (): void => {
  if (b < 199) b += 1;
};
export const incC = (): void => {
  if (c < 199) c += 1;
};
export const ok = (): boolean => a >= 0;
`;

// Entorno mínimo y propio (L-021): solo PATH y HOME.
const envFor = (root: string): NodeJS.ProcessEnv => ({ PATH: process.env['PATH'] ?? '/usr/bin:/bin', HOME: root });

let hidden = { status: null as number | null, out: '' };

beforeAll(() => {
  const files: Record<string, string> = { ...FIXTURES };
  for (const [path, [source]] of Object.entries(HIDING_MODELS)) {
    files[path] = source;
  }
  const root = makeTree(files);
  const result = runBounded('bash', [SCRIPT, root], { cwd: root, env: envFor(root), timeoutMs: RUN_TIMEOUT_MS });
  hidden = { status: result.status, out: `${result.stdout}\n${result.stderr}` };
}, CASE_TIMEOUT_MS);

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
      expect(hidden.out).not.toContain(`ok: modelo ${path}`);
      expect(hidden.out).toContain(`FALLA: modelo ${path}`);
    },
  );
});

describe('test-tla.sh leaves no tla process behind when it is stopped', () => {
  it(
    'kills its running tla-ts children when it gets SIGTERM',
    () => {
      const root = makeTree({ ...FIXTURES, [`${MODELS}/long-model.tla.ts`]: LONG_MODEL });
      // Lanza el corredor, espera a que tla esté explorando el modelo largo (4 s más, para pasar el arranque de tla-ts:
      // si la señal llega durante el arranque, los hijos mueren solos al borrarse su directorio y la prueba no mide
      // nada), le manda SIGTERM y, 1 s después de que terminó, cuenta los procesos de tla de ese árbol que siguen vivos.
      // Al final los mata igual, para no dejar huérfanos de la propia prueba.
      const probe = [
        'bash "$1" "$2" >/dev/null 2>&1 & s=$!',
        'for _ in $(seq 200); do pgrep -f "cli.js $2/.*long-model" >/dev/null && break; sleep 0.1; done',
        'sleep 4; pgrep -af "cli.js $2/" >&2; kill -TERM "$s"; wait "$s"; sleep 1',
        'echo "left=$(pgrep -fc "tla-ts/dist/cli.js $2/")"',
        'pkill -KILL -f "$2/" || true',
      ].join('\n');
      const result = runBounded('bash', ['-c', probe, 'probe', SCRIPT, root], {
        cwd: root,
        env: envFor(root),
        timeoutMs: RUN_TIMEOUT_MS,
      });

      expect(result.stdout.trim()).toBe('left=0');
    },
    CASE_TIMEOUT_MS,
  );
});
