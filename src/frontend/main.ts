// Punto de entrada del renderer (015 T022): arranca el componente raíz con el tema y la i18n de app.config.ts. Angular 22
// corre sin zone.js por defecto. Una falla del arranque queda como rechazo sin atrapar: llega a la consola, donde la ve
// la prueba E2E (FR-030).
import { bootstrapApplication } from '@angular/platform-browser';

import { App } from './app/app';
import { appConfig } from './app/app.config';

await bootstrapApplication(App, appConfig);
