// Punto de entrada de la galería de componentes (010 T016): solo lo usa la configuración `gallery` de angular.json, que
// compila a dist/gallery. El build de la app (main.ts de src/frontend, dist/frontend) no la alcanza: nada fuera de esta
// carpeta la importa (regla `gallery-dev-only` de dependency-cruiser). Usa la misma configuración que la app: tema, i18n y
// manejo de errores, así lo que se ve es lo que va a ver la app.
import { bootstrapApplication } from '@angular/platform-browser';

import { appConfig } from '../app/app.config';
import { Gallery } from './gallery';

// Sin el try/catch de src/frontend/main.ts a propósito: la galería es una herramienta de desarrollo y pruebas, y si no
// arranca tiene que fallar ruidosa (rechazo sin atrapar en la consola), para que la prueba E2E y quien la abre lo vean,
// en vez de un aviso de arranque fallido pensado para el usuario final.
await bootstrapApplication(Gallery, appConfig);
