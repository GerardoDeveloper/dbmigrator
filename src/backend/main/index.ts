// Punto de entrada del sidecar `core` (012 T002, 001 T018): lo lanza el shell con stdin/stdout como canal enmarcado y
// los argumentos de `core-args.ts`. Lo primero es la guarda de stdout (012 FR-005 (a)). El código de salida queda en
// `process.exitCode`: el proceso termina cuando se vacían las tuberías, sin `process.exit`, que cortaría la última trama.
import { arch, release, tmpdir } from 'node:os';

import { claimStdout } from '@infrastructure/system/StdoutGuard';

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
