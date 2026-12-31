// Punto de entrada del sidecar `core` (012 T002, 001 T018): lo lanza el shell con stdin/stdout como canal enmarcado y
// los argumentos de `core-args.ts`. Lo primero es la guarda de stdout (012 FR-005 (a)). El código de salida queda en
// `process.exitCode`: el proceso termina cuando se vacían las tuberías, sin `process.exit`, que cortaría la última trama.
// Si el shell no lee stdout, la tubería no se vacía nunca: pasado el plazo, `process.exit` (FR-008).
import { arch, release, tmpdir } from 'node:os';
import type { Writable } from 'node:stream';

import { claimStdout } from '@infrastructure/system/StdoutGuard';

// FR-008 da 2 s desde el cierre de stdin: 1 s para vaciar stdout deja el resto para cerrar `engine`.
const FLUSH_DEADLINE_MS = 1000;

// Se cumple con `true` cuando todo lo escrito en `stream` salió, o con `false` si vence `deadlineMs` antes.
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
// Import dinámico a propósito: el resto de la app se evalúa recién con stdout ya tomado, así una dependencia que
// escribe al importarse no mete bytes en el protocolo. Un import estático se evaluaría antes de `claimStdout`.
const { startCore } = await import('./composition-root');
process.exitCode = await startCore(
  {
    argv: process.argv.slice(2),
    env: process.env,
    execPath: process.execPath,
    execArgv: process.execArgv,
    stdin: process.stdin,
    stdout,
    stderr: process.stderr,
    host: { platform: process.platform, release: release(), arch: arch(), tempDir: tmpdir() },
  },
  new AbortController().signal,
);
if (!(await flushed(stdout, FLUSH_DEADLINE_MS))) process.exit();
