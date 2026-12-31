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
 * Proveedores del manejo global de errores.
 *
 * @returns Los proveedores.
 */
export function provideErrorHandling(): EnvironmentProviders {
  return makeEnvironmentProviders([
    provideBrowserGlobalErrorListeners(),
    { provide: ErrorHandler, useClass: AppErrorHandler },
  ]);
}
