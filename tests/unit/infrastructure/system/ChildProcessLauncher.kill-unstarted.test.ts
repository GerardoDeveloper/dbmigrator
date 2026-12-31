// ODD de 012 FR-008: `kill()` sobre un hijo que no arrancó (ENOENT) no envía ninguna señal. Antes del evento `error`,
// Node conserva el manejador nativo sin pid y la señal iba al pid 0: mataba a todo el grupo de quien llamaba. La parte
// que podría matar corre en otro proceso con su propio grupo (`runBounded` usa `detached`), así no alcanza a Vitest.
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { runBounded } from '../../../support/bounded-spawn.ts';
import { SIDECAR_HOOKS } from '../../../support/sidecar-process.ts';

const SCRIPT = fileURLToPath(new URL('../../../support/launcher-kill-unstarted.ts', import.meta.url));
const ATTEMPTS = '200';

describe('LaunchedChild.kill on a child that never started', () => {
  it('sends no signal, so the caller and its process group survive many immediate kills', () => {
    const run = runBounded(process.execPath, ['--import', SIDECAR_HOOKS, SCRIPT, ATTEMPTS]);

    expect({ status: run.status, signal: run.signal, stdout: run.stdout }).toEqual({
      status: 0,
      signal: null,
      stdout: 'vivo\n',
    });
  });
});
