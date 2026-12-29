# src/frontend/

**A quién va dirigido**: a quien escribe o revisa la UI de DBMigrator (Angular, la capa `renderer`).
**Qué supone**: saber Angular standalone, señales (`input()`, `output()`, `model()`), Vitest y lo básico de CSS con
variables (`var()` y `light-dark()`). El resto del contexto está en `CLAUDE.md`.

## Qué hay hoy

- `index.html`: `lang="es-AR"`, título `DBMigrator` y un `dbm-root` vacío que Angular llena.
- `main.ts`: arranca `App` con `bootstrapApplication` y `appConfig`. Angular 22 corre sin zone.js.
- `app/app.config.ts`: la configuración de arranque. Une el tema (`provideTheme`) y la i18n (`provideI18n`).
- `app/app.ts`: el componente raíz, con un `<main>` y un único `<h1>` con `app.title`.
- `app/i18n/`: Transloco con el catálogo de `src/backend/shared/i18n/`, mensajes ICU y `es-AR` por defecto. Ver
  [`../backend/shared/i18n/README.md`](../backend/shared/i18n/README.md).
- `app/theme.ts` y `app/theme/`: los tokens de diseño. `theme.ts` es la única fuente de tokens.
- `styles.css`: estilos globales. Solo leen tokens; no tiene colores ni tamaños sueltos.
- `shared-ui/atoms/button/`: el átomo `dbm-button`, con la variante `primary` o `secondary`.
- `shared-ui/molecules|organisms|templates/` y `features/` están vacíos (solo `.gitkeep`). Llegan con las features de UI.
- Fuente Inter: `@fontsource/inter` (400, 500 y 600) en la lista `styles` de `angular.json`. No hay CDN.

El simulador del IPC todavía no existe, porque no hay canales de IPC. Lo trae 001 T031. Hasta entonces, la pantalla no
habla con el backend.

## Reglas de la capa

- **Solo importa `shared`.** `depcruise` (`.dependency-cruiser.cjs`) rechaza cualquier import de `src/backend/` que no sea
  `shared`, y los módulos de Node. La única excepción práctica son los catálogos de `@shared/i18n/`. El motivo: el
  WebView no tiene Node, y el renderer no puede conocer la lógica del backend.
- **Todo componente es `OnPush`.** Es la regla del proyecto, sin excepciones.
- **Atomic Design** (Art. XVIII 1.9.0, 015 FR-041): los componentes reutilizables van en `shared-ui/{atoms,molecules,organisms,templates}/`.
  Son agnósticos: reciben datos por `input()` y avisan por `output()`, sin inyectar stores, Facades ni servicios de dominio.
  Solo las páginas de `features/<feature>/pages/` conectan el store y la Facade.
- **Sin estilos en línea.** La CSP del WebView no tiene `unsafe-inline`: no uses `style="..."` en plantillas ni `<style>` en
  línea. Los colores y tamaños salen de los tokens.
- **Textos**: todo texto de interfaz sale del catálogo. No dejes texto suelto en las plantillas nuevas.

## Tema

`app/theme.ts` arma todas las propiedades CSS del tema y las aplica sobre `<html>` antes del primer dibujo
(`provideTheme`). Son dos familias:

- `--dbm-*`: los tokens propios. Los componentes de DBMigrator leen solo estos. Por ejemplo `--dbm-color-primary`,
  `--dbm-space-4`, `--dbm-font-size-sm`, `--dbm-radius` y `--dbm-focus-ring-width`.
- `--mat-sys-*`: el sistema que leen los componentes de Angular Material (`--mat-sys-body-medium`, `--mat-sys-primary`, etc.).

Cada color es `light-dark(claro, oscuro)`. `styles.css` declara `color-scheme: light dark`, así que el navegador elige el
esquema con `prefers-color-scheme` y cambia en vivo, sin JavaScript.

Los valores salen de `app/theme/`: `palettes.ts` (tonos), `color-roles.ts` (qué tono usa cada rol en cada esquema) y
`scales.ts` (espaciado, tipografía, radios y anillo de foco). La prueba `app/theme.spec.ts` comprueba el contraste de los
pares de texto y de foco.

### Cómo sumar un token

1. Si es un color nuevo que usa una paleta existente, agregá la regla en `app/theme/color-roles.ts` (`SEMANTIC_ROLES` para
   los propios, `MATERIAL_ROLES` para Material). Si pide un tono que la paleta no tiene, sumalo en `app/theme/palettes.ts`.
   `theme.spec.ts` falla si falta.
2. Si es un espacio, un tamaño o un radio, agregalo a `SPACING`, `FONT_SIZES` o `RADIUS` en `app/theme/scales.ts`.
3. No hace falta tocar `theme.ts`: `themeProperties()` ya recorre esas tablas y genera las propiedades.
4. Usalo en el componente con `var(--dbm-...)`, nunca con el valor escrito.

## Textos (i18n)

Los textos viven en `src/backend/shared/i18n/es-AR.json`. Para sumar uno:

1. Agregá la clave en `es-AR.json`, anidada por tema (`"connections": { "count": "…" }`).
2. Úsala en la plantilla con el pipe de Transloco: `{{ 'connections.count' | transloco }}`.
3. Si lleva un número, usá `{n, number}` dentro del mensaje, y pasá el parámetro:
   `"count": "{n, number} conexiones"` y `{{ 'connections.count' | transloco: { n: total } }}`.
   Con `{n}` solo, el número sale sin separador de miles (`1234`).

Reglas:

- El texto del botón (o de cualquier átomo) es verbo más objeto y llega ya traducido, por `ng-content`.
- `translateObject` no pasa por el traductor ICU: no lo uses con mensajes que tengan parámetros.
- El idioma `en` está preparado y su catálogo está vacío. Un texto que falta en `en` cae en `es-AR`.

## Átomo `dbm-button`

```html
<!-- `guardar()` es un método de ejemplo del componente que usa el átomo; el texto ya viene traducido. -->
<dbm-button variant="primary" (pressed)="guardar()">{{ 'app.title' | transloco }}</dbm-button>
```

- `variant`: `primary` (la acción principal de la vista, una sola) o `secondary` (por defecto).
- `disabled`: no emite `pressed`. Queda en el orden de Tab con `aria-disabled`, para que el teclado llegue a él.
- Siempre es `type="button"`: Enter dentro de un campo no lo dispara.

## Cómo correrla

- `make dev-web`: sirve la app en `http://127.0.0.1:4200`, dentro de Docker. El puerto se publica solo en `127.0.0.1`.
- `npm run dev:web`: lo mismo (`ng serve`) fuera de Docker, en localhost. Necesita Node 24.21.0 y `npm ci` previo.

## Cómo probarla

- `npm run test:components`: corre `ng test` con cobertura y los umbrales de `angular.json`. Solo toma `src/frontend/**/*.spec.ts`.
- `make test-e2e-web`: abre la app en Chromium contra `make dev-web` y revisa consola, red y axe-core, en claro y en oscuro.
  La CSP estricta se prueba aparte, sobre el build de producción. Detalle en
  [`documentation/pruebas.md`](../../documentation/pruebas.md#prueba-web-en-chromium).
- `make verify` corre `npm run test:components`. La prueba en Chromium no entra en `make verify`: se corre aparte con `make test-e2e-web`.
