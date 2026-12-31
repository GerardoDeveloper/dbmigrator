// Punto de entrada del renderer (015 T022, 001 T014): arranca el componente raíz con la configuración de app.config.ts.
// Angular 22 corre sin zone.js por defecto. Si el arranque falla, se ve el aviso de arranque fallido: el ErrorHandler
// ya lo dibujó (y registró la falla) si Angular llegó a llamarlo; si la falla fue antes, al crear el inyector, lo hace
// este catch. En los dos casos el rechazo no queda sin atrapar y el mensaje original no llega a la consola.
import { bootstrapApplication } from '@angular/platform-browser';

import { App } from './app/app';
import { appConfig } from './app/app.config';
import { writeDiagnostic } from './app/errors/app-error-handler';
import { showBootFailure } from './app/errors/boot-failure';
import { describeError } from './app/errors/describe-error';

try {
  await bootstrapApplication(App, appConfig);
} catch (error: unknown) {
  if (showBootFailure(document)) {
    writeDiagnostic(describeError(error, 1));
  }
}
