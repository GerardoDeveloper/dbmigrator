// Composición del renderer (010 T001, T002 y T004, 001 T014): i18n, tema, íconos y manejo global de errores, los
// proveedores que necesita toda pantalla.
import type { ApplicationConfig } from '@angular/core';

import { provideIcons } from '../shared-ui/atoms/icon/icon';
import { provideErrorHandling } from './errors/provide-error-handling';
import { provideI18n } from './i18n/provide-i18n';
import { provideTheme } from './theme';

/** Configuración de arranque de la app: la usan `main.ts` y las pruebas de la raíz. */
export const appConfig: ApplicationConfig = {
  providers: [provideErrorHandling(), provideTheme(), provideIcons(), ...provideI18n()],
};
