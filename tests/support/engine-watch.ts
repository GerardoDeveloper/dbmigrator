// Precargas de prueba para el vigía del padre de `engine` (012 T005, FR-008): `engine-ready.ts` y `engine-hang.ts` las
// usan. Se cargan con el `--import` de `core`, que `engine` hereda; solo actúan en `engine` (el único que recibe
// `--parent-pid`). Cuando el hilo vigía ya está en línea, escriben en stderr `engine-watch <pid>` (síncrono: `engine`
// copia su stderr al de `core`) y, en la variante colgada, bloquean el bucle de eventos para siempre: así `engine` no
// lee ni el `Shutdown` ni el cierre de su stdin. Van por evento (el `online` del hilo), no por tiempo. No entran en el
// producto.
import { writeSync } from 'node:fs';
import type { Worker } from 'node:worker_threads';

/** Prefijo de la línea que escriben las precargas: `engine-watch <pid>`. */
export const ENGINE_WATCH = 'engine-watch';

// `hang`: después de avisar, bloquea el hilo principal (un Run con CPU larga en el hilo equivocado, por ejemplo).
export function reportWhenWatched(hang: boolean): void {
  if (!process.argv.some((arg) => arg.startsWith('--parent-pid='))) return;
  process.once('worker', (worker: Worker) => {
    worker.once('online', () => {
      writeSync(2, `${ENGINE_WATCH} ${String(process.pid)}\n`);
      if (hang) for (;;) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0);
    });
  });
}
