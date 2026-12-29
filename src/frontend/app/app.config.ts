// Composición del renderer (010 T002): los proveedores que necesita toda pantalla.
import type { ApplicationConfig } from '@angular/core';

import { provideI18n } from './i18n/provide-i18n';

/** Configuración de arranque de la app: la usan `main.ts` y las pruebas de la raíz. */
export const appConfig: ApplicationConfig = {
  providers: [...provideI18n()],
};
