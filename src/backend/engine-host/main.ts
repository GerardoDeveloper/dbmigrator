// Punto de entrada del sidecar `engine` (012 T002, 001 T019): lo lanza `core` con stdin/stdout como canal enmarcado.
// Lo primero es la guarda de stdout (012 FR-005 (a)); después el ciclo de vida, que termina con `Shutdown`, con el
// cierre de stdin o con un canal roto. El código de salida queda en `process.exitCode`: el proceso termina solo cuando
// se vacían las tuberías, sin `process.exit`, que podría cortar la última trama.
import { claimStdout } from '@infrastructure/system/StdoutGuard';

const output = claimStdout(process, globalThis);
// Import dinámico a propósito: el resto de la app se evalúa recién con stdout ya tomado, así una dependencia que
// escribe al importarse no mete bytes en el protocolo. Un import estático se evaluaría antes de `claimStdout`.
const [{ createEngineParts }, { ENGINE_EXIT_CODES, runEngine }] = await Promise.all([
  import('./composition-root'),
  import('./engine'),
]);
const parts = createEngineParts({ input: process.stdin, output, diagnostics: process.stderr });
process.exitCode = ENGINE_EXIT_CODES[await runEngine(parts, new AbortController().signal)];
