// Precarga de prueba (012 T005, test-breaker): como engine-hang.ts, pero bloquea el hilo principal de `engine` en cuanto
// se crea el hilo vigía, sin esperar su `online`. Así el bucle principal nunca procesa nada del hilo: el vigía tiene que
// arrancar y disparar solo, sin ayuda del bucle bloqueado. Avisa `engine-watch <pid>` antes de bloquear. No entra en el
// producto.
import { writeSync } from 'node:fs';

import { ENGINE_WATCH } from './engine-watch.ts';

if (process.argv.some((arg) => arg.startsWith('--parent-pid='))) {
  process.once('worker', () => {
    writeSync(2, `${ENGINE_WATCH} ${String(process.pid)}\n`);
    for (;;) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0);
  });
}
