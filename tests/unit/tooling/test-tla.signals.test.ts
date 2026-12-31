// Señales en scripts/dev/test-tla.sh (015 T034, FR-043): con TERM, INT o HUP el corredor detiene sus corridas de tla y
// sale con 128 + número de la señal, distinto de 0. Complementa la prueba adversarial de SIGTERM (que solo cuenta los
// procesos) con el código de salida y con las otras dos señales.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';

import { runBounded } from '../../support/bounded-spawn.ts';
import { makeTree, removeTrees, REPO_ROOT } from './fixture-tree.ts';

const SCRIPT = join(REPO_ROOT, 'scripts/dev/test-tla.sh');
const MODELS = 'src/backend/tla-tsTest';
const FIXTURES: Readonly<Record<string, string>> = Object.fromEntries(
  ['invariant-violated', 'deadlock', 'unexpected-throw', 'invariant-holds'].map((name) => {
    const path = `${MODELS}/fixtures/${name}.tla.ts`;
    return [path, readFileSync(join(REPO_ROOT, path), 'utf8')];
  }),
);
// Tres contadores de 0 a 199: millones de estados, para que tla siga explorando cuando llega la señal.
const LONG_MODEL = [
  '// Modelo de prueba de señales (FR-043).',
  'let a = 0;',
  'let b = 0;',
  'let c = 0;',
  'export const incA = (): void => {\n  if (a < 199) a += 1;\n};',
  'export const incB = (): void => {\n  if (b < 199) b += 1;\n};',
  'export const incC = (): void => {\n  if (c < 199) c += 1;\n};',
  'export const ok = (): boolean => a >= 0;',
  '',
].join('\n');
const RUN_TIMEOUT_MS = 60_000;
const CASE_TIMEOUT_MS = 80_000;

afterAll(removeTrees);

describe('test-tla.sh stops its tla runs and fails when it gets a signal', () => {
  it.each([
    ['TERM', 143],
    ['INT', 130],
    ['HUP', 129],
  ])(
    'on SIG%s exits with %i and leaves no tla process',
    (signal, code) => {
      const root = makeTree({ ...FIXTURES, [`${MODELS}/long-model.tla.ts`]: LONG_MODEL });
      // set -m: el corredor va en su propio grupo y no hereda SIGINT ignorado (bash ignora INT en un trabajo en segundo
      // plano sin control de trabajos). Espera a que tla explore el modelo largo (5 s, más que el arranque de tla-ts), manda la señal solo al corredor y,
      // 1 s después de que terminó, cuenta los tla de este árbol que siguen vivos. Al final mata lo que quede, para no
      // dejar huérfanos de la propia prueba.
      const probe = [
        'set -m',
        'bash "$1" "$2" >/dev/null 2>&1 & s=$!',
        'for _ in $(seq 200); do pgrep -f "cli.js $2/.*long-model" >/dev/null && break; sleep 0.1; done',
        'seen=$(pgrep -fc "cli.js $2/.*long-model"); sleep 5',
        'kill -"$3" "$s"; wait "$s"; code=$?; sleep 1',
        'echo "seen=$seen code=$code left=$(pgrep -fc "tla-ts/dist/cli.js $2/")"',
        'pkill -KILL -f "$2/" || true',
      ].join('\n');
      const result = runBounded('bash', ['-c', probe, 'probe', SCRIPT, root, signal], {
        cwd: root,
        env: { PATH: process.env['PATH'] ?? '/usr/bin:/bin', HOME: root },
        timeoutMs: RUN_TIMEOUT_MS,
      });

      expect(result.stdout.trim()).toMatch(new RegExp(`^seen=[1-9][0-9]* code=${String(code)} left=0$`, 'u'));
    },
    CASE_TIMEOUT_MS,
  );
});
