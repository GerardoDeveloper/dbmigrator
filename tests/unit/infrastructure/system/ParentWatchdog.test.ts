// Adapter del hilo vigía (012 T005, FR-008) con un worker_thread real: con el padre correcto no avisa nada ni retiene
// al proceso, y si el hilo falla al arrancar (datos inválidos) avisa una sola vez. Solo se le pasa el padre real de este
// proceso o un PID inválido: con otro PID válido mataría al proceso de la prueba. La prueba de proceso de engine
// (orphans.process.test.ts) cubre el disparo.
import { describe, expect, it } from 'vitest';

import { startParentWatchdog } from '@infrastructure/system/ParentWatchdog';

describe('startParentWatchdog', () => {
  it('reports once that the watchdog stopped when its thread fails to start', async () => {
    let stops = 0;
    const stopped = new Promise<void>((resolve) => {
      startParentWatchdog(Number.NaN, () => {
        stops += 1;
        resolve();
      });
    });
    await stopped;
    // Un tic más para que, si llegaran `error` y `exit`, se vean los dos.
    await new Promise((resolve) => setImmediate(resolve));

    expect(stops).toBe(1);
  });
});
