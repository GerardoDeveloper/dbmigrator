// Manejo global de errores del renderer (001 T014): el ErrorHandler propio y los oyentes oficiales de Angular para los
// errores y rechazos sin atrapar de la ventana (`provideBrowserGlobalErrorListeners`, Angular 22).
import {
  ErrorHandler,
  makeEnvironmentProviders,
  provideBrowserGlobalErrorListeners,
  type EnvironmentProviders,
} from '@angular/core';

import { AppErrorHandler } from './app-error-handler';

/**
 * Proveedores del manejo global de errores del renderer: el `AppErrorHandler` como `ErrorHandler` de Angular y los
 * oyentes de `error` y `unhandledrejection` de la ventana.
 *
 * Porqué los oyentes: sin ellos, los rechazos de promesas y los errores de eventos de la ventana no pasan por
 * `ErrorHandler`, y no llegan al aviso.
 *
 * Efectos: ninguno hasta que el inyector se crea. Va una sola vez en `appConfig.providers` (`app.config.ts`).
 *
 * @returns Los proveedores de entorno, para pasar a `bootstrapApplication`.
 */
export function provideErrorHandling(): EnvironmentProviders {
  return makeEnvironmentProviders([
    provideBrowserGlobalErrorListeners(),
    { provide: ErrorHandler, useClass: AppErrorHandler },
  ]);
}
