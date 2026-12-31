// Lanzador del hilo vigía del padre de `engine` (012 FR-008, L-004, ADR-0008). Patrón: Adapter, porque deja a
// `node:worker_threads` detrás de una función chica que usa el composition root de `engine`. El hilo recibe solo el PID
// esperado del padre y el período: sin entorno (`env: {}`), sin las opciones de Node del proceso (`execArgv: []`) y con
// su stdout separado del proceso, así nunca escribe en el protocolo; su stderr es el de diagnóstico de `engine`.
// Está `unref`: no retiene la salida normal de `engine`. Si el hilo falla al arrancar o termina, se avisa a quien lo
// lanzó: `engine` no sigue sin vigilancia en silencio.
import { extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';

import { PARENT_POLL_MS, WATCHDOG_ROLE } from './parent-watchdog.worker';

/** Arranca el vigía del padre `parentPid`; `onStopped` corre una sola vez si el hilo falla o termina. */
export type ParentWatchdogLauncher = (parentPid: number, onStopped: () => void) => void;

// Ruta del hilo: el archivo hermano con la misma extensión que este módulo. Desde el código fuente, `.ts` al lado de
// este archivo; en el paquete de 001 T021 este módulo queda dentro de `engine.js`, así que el hilo tiene que ser una
// entrada propia de esbuild que salga como `parent-watchdog.worker.js` en la misma carpeta que `engine.js`.
const WORKER_URL = new URL(`./parent-watchdog.worker${extname(fileURLToPath(import.meta.url))}`, import.meta.url);

export const startParentWatchdog: ParentWatchdogLauncher = (parentPid, onStopped) => {
  const worker = new Worker(WORKER_URL, {
    name: 'parent-watchdog',
    workerData: { role: WATCHDOG_ROLE, parentPid, pollMs: PARENT_POLL_MS },
    env: {},
    execArgv: [],
    argv: [],
    // Separado del stdout del proceso y sin leer: el hilo no escribe nada. Leerlo (`resume`) retendría al proceso
    // aunque el hilo esté `unref`, y `engine` no terminaría al cerrarse su stdin.
    stdout: true,
  });
  const state = { stopped: false };
  const stop = (): void => {
    if (state.stopped) return;
    state.stopped = true;
    onStopped();
  };
  // Un error del hilo (falla al cargar, `workerData` inválido) llega como `error` y después como `exit`.
  worker.on('error', stop);
  worker.once('exit', stop);
  worker.unref();
};
