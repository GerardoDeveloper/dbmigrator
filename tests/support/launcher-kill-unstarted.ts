// Proceso de prueba (ODD de 012 FR-008): lanza con `launchChild` un programa inexistente y llama a `kill()` enseguida,
// muchas veces. Si `kill()` enviara una señal sin pid (el manejador nativo vive hasta el evento `error`), la señal iría
// al pid 0, es decir a todo el grupo de este proceso, y moriría por SIGKILL. Si sobrevive, escribe «vivo» y sale con 0.
// Corre en su propio grupo (`runBounded` usa `detached`), así un fallo no alcanza a Vitest. No entra en el producto.
import { writeSync } from 'node:fs';
import { PassThrough } from 'node:stream';

import { launchChild } from '@infrastructure/system/ChildProcessLauncher';

// Intentos: sin el arreglo, en 30 corridas el grupo murió siempre antes del décimo intento (el primero nunca falla);
// con 200, sobrevivir sin el arreglo es prácticamente imposible.
const ATTEMPTS = Number(process.argv[2] ?? '200');

for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
  const diagnostics = new PassThrough();
  diagnostics.resume();
  const child = launchChild({ command: '/nonexistent/dbm-engine', args: [], env: {} }, diagnostics);
  child.kill();
  await child.exited;
}
writeSync(1, 'vivo\n');
