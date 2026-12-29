# src/frontend/

**A quién va dirigido**: a quien escribe o revisa la UI de DBMigrator (Angular, la capa `renderer`).
**Qué supone**: saber Angular standalone, señales (`input()`, `output()`, `model()`) y Vitest. El resto del contexto está en `CLAUDE.md`.

## Qué hay hoy

Es la primera pantalla (015 T022). Solo muestra el nombre del producto:

- `index.html`: `lang="es-AR"`, título `DBMigrator` y un `dbm-root` vacío que Angular llena.
- `main.ts`: arranca `App` con `bootstrapApplication`. Angular 22 corre sin zone.js.
- `app/app.ts`: el componente raíz, con un `<main>` y un único `<h1>`.
- `app/app.spec.ts` y `main.spec.ts`: las pruebas de componente de esa pantalla.
- `shared-ui/` y `features/` están vacías (solo `.gitkeep`). Llegan con las features de UI.

El simulador del IPC todavía no existe, porque no hay canales de IPC. Lo trae 001 T031, con `fileReplacements` que solo se aplican en desarrollo. Hasta entonces, la pantalla no habla con el backend.

## Reglas de la capa

- **Solo importa `shared`.** `depcruise` (`.dependency-cruiser.cjs`) rechaza cualquier import de `src/backend/` que no sea `shared`, y los módulos de Node. El motivo: el WebView no tiene Node, y el renderer no puede conocer la lógica del backend.
- **Todo componente es `OnPush`.** Es la regla del proyecto, sin excepciones.
- **Atomic Design** (Art. XVIII 1.9.0, 015 FR-041): los componentes reutilizables van en `shared-ui/{atoms,molecules,organisms,templates}/`. Son agnósticos: reciben datos por `input()` y avisan por `output()`, sin inyectar stores, Facades ni servicios de dominio. Solo las páginas de `features/<feature>/pages/` conectan el store y la Facade.
- **Textos**: fijos hasta que llegue i18n (010 T002). No dejes texto de interfaz suelto en las plantillas nuevas.

## Cómo correrla

- `make dev-web`: sirve la app en `http://127.0.0.1:4200`, dentro de Docker. El puerto se publica solo en `127.0.0.1`.
- `npm run dev:web`: lo mismo (`ng serve`) fuera de Docker, en localhost. Necesita Node 24.21.0 y `npm ci` previo.

## Cómo probarla

- `npm run test:components`: corre `ng test` con cobertura y los umbrales de `angular.json`. Solo toma `src/frontend/**/*.spec.ts`.
- `make test-e2e-web`: abre la app en Chromium y revisa consola, red y axe-core. Detalle en [`documentation/pruebas.md`](../../documentation/pruebas.md#prueba-web-en-chromium).
- `make verify` corre `npm run test:components`. La prueba en Chromium no entra en `make verify`: se corre aparte con `make test-e2e-web`.
