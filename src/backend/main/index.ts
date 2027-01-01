// Punto de entrada del sidecar `core` (012 T002, 001 T018): lo lanza el shell con stdin/stdout como canal enmarcado y
// los argumentos de `core-args.ts`. Lo primero es la guarda de stdout (012 FR-005 (a)). El código de salida queda en
// `process.exitCode`: el proceso termina cuando se vacían las tuberías, sin `process.exit`, que cortaría la última trama.
// SIGTERM cierra igual que `Shutdown`.
// Si el shell no lee stdout, la tubería no se vacía nunca: pasado el plazo, `process.exit` (FR-008).
import { arch, release, tmpdir } from 'node:os';
import type { Writable } from 'node:stream';

import { claimStdout } from '@infrastructure/system/StdoutGuard';

// FR-008 da 2 s desde el cierre de stdin: 1 s para vaciar stdout y, antes, hasta 0,7 s para cerrar `engine`
// (`ENGINE_STOP_GRACE_MS` más `ENGINE_KILL_WAIT_MS` en `core.ts`), con margen para lo demás.
const FLUSH_DEADLINE_MS = 1000;

/**
 * Espera a que todo lo escrito en `stream` salga del proceso, con un plazo.
 *
 * Porqué: `process.exitCode` deja que Node termine solo cuando la tubería se vacía. Si el shell dejó de leer stdout,
 * eso no pasa nunca. Este plazo es la salida de respaldo: al vencer, `index` llama a `process.exit` (012 FR-008).
 *
 * Contrato: la escritura vacía se encola detrás de lo ya escrito, así que su callback corre cuando salió todo lo
 * anterior. El temporizador está `unref`: no mantiene vivo al proceso.
 *
 * Errores: no lanza. Un error de escritura no cambia el resultado: el callback se llama igual.
 *
 * Efectos: escribe 0 bytes en `stream` (E/S). Complejidad: O(1) tiempo y memoria.
 *
 * @param stream - Flujo de salida del protocolo, el stdout tomado por `claimStdout`.
 * @param deadlineMs - Plazo en milisegundos. `FLUSH_DEADLINE_MS` en producción.
 * @returns `true` si todo salió antes del plazo; `false` si el plazo venció primero.
 */
function flushed(stream: Writable, deadlineMs: number): Promise<boolean> {
  return new Promise((resolve) => {
    // El temporizador no retiene el proceso: si la tubería se vacía antes, Node termina solo.
    const timer = setTimeout(() => {
      resolve(false);
    }, deadlineMs).unref();
    // Una escritura vacía: su callback corre recién cuando salió todo lo anterior (las escrituras van en orden).
    stream.write(new Uint8Array(0), () => {
      clearTimeout(timer);
      resolve(true);
    });
  });
}

const stdout = claimStdout(process, globalThis);
// SIGTERM (cierre de sesión o apagado del sistema en Linux) pide el mismo cierre ordenado que `Shutdown` (§26.6): cierra
// `engine`, la App DB y la carpeta. Se engancha antes de cargar el resto para que una señal durante el arranque también
// lo corte entre pasos. `on` y no `once`: una segunda señal no vuelve a la acción por defecto, que mataría a `core` a
// mitad del cierre; `abort` es idempotente, así que el cierre corre una sola vez. Fuera de Linux no está probado.
const termination = new AbortController();
process.on('SIGTERM', () => {
  termination.abort();
});
// Import dinámico a propósito: el resto de la app se evalúa recién con stdout ya tomado, así una dependencia que
// escribe al importarse no mete bytes en el protocolo. Un import estático se evaluaría antes de `claimStdout`.
const { startCore } = await import('./composition-root');
process.exitCode = await startCore(
  {
    argv: process.argv.slice(2),
    env: process.env,
    execPath: process.execPath,
    execArgv: process.execArgv,
    pid: process.pid,
    stdin: process.stdin,
    stdout,
    stderr: process.stderr,
    host: { platform: process.platform, release: release(), arch: arch(), tempDir: tmpdir() },
  },
  termination.signal,
);
// Ya no se lee nada del shell. Tras SIGTERM (o un `Shutdown` sin cierre de stdin) la lectura pendiente de stdin
// mantendría vivo al proceso para siempre.
process.stdin.destroy();
if (!(await flushed(stdout, FLUSH_DEADLINE_MS))) process.exit();
