// Punto de entrada del sidecar `engine` (012 T002, 001 T019): lo lanza `core` con stdin/stdout como canal enmarcado.
// Lo primero es la guarda de stdout (012 FR-005 (a)); después el vigía del padre (FR-008) y el ciclo de vida, que
// termina con `Shutdown`, con el cierre de stdin, con un canal roto o si el vigía se detiene. El código de salida queda
// en `process.exitCode`: el proceso termina solo cuando se vacían las tuberías, sin `process.exit`, que podría cortar
// la última trama. Si el padre muere con el bucle bloqueado, el vigía mata el proceso desde su hilo.
import { claimStdout } from '@infrastructure/system/StdoutGuard';

const output = claimStdout(process, globalThis);
// Import dinámico a propósito: el resto de la app se evalúa recién con stdout ya tomado, así una dependencia que
// escribe al importarse no mete bytes en el protocolo. Un import estático se evaluaría antes de `claimStdout`.
const [{ startEngineHost }, { startParentWatchdog }] = await Promise.all([
  import('./composition-root'),
  import('@infrastructure/system/ParentWatchdog'),
]);
process.exitCode = await startEngineHost(
  {
    argv: process.argv.slice(2),
    input: process.stdin,
    output,
    diagnostics: process.stderr,
    watchParent: startParentWatchdog,
  },
  new AbortController().signal,
);
// Ya no se lee nada de `core`. Si el ciclo se cortó sin que se cerrara stdin (el vigía se detuvo), la lectura pendiente
// mantendría vivo al proceso para siempre y `engine` no saldría con `ENGINE_WATCHDOG_LOST` (FR-008).
process.stdin.destroy();
