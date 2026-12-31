// Punto de entrada del sidecar `engine` (012 T002, 001 T019): lo lanza `core` con stdin/stdout como canal enmarcado.
// Lo primero es la guarda de stdout (012 FR-005 (a)); después el ciclo de vida, que termina con `Shutdown`, con el
// cierre de stdin o con un canal roto. El código de salida queda en `process.exitCode`: el proceso termina solo cuando
// se vacían las tuberías, sin `process.exit`, que podría cortar la última trama.
import { claimStdout } from '@infrastructure/system/StdoutGuard';

import { createEngineParts } from './composition-root';
import { ENGINE_EXIT_CODES, runEngine } from './engine';

const output = claimStdout(process, globalThis);
const parts = createEngineParts({ input: process.stdin, output, diagnostics: process.stderr });
process.exitCode = ENGINE_EXIT_CODES[await runEngine(parts, new AbortController().signal)];
