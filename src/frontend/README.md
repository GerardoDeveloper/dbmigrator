# src/frontend/

**A quién va dirigido**: a quien escribe o revisa la UI de DBMigrator (Angular, la capa `renderer`).
**Qué supone**: saber Angular standalone, señales (`input()`, `output()`, `model()`), Vitest y lo básico de CSS con
variables (`var()` y `light-dark()`). El resto del contexto está en `CLAUDE.md`.

## Qué hay hoy

- `index.html`: `lang="es-AR"`, título `DBMigrator` y un `dbm-root` vacío que Angular llena.
- `main.ts`: arranca `App` con `bootstrapApplication` y `appConfig`. Angular 22 corre sin zone.js.
- `app/app.config.ts`: la configuración de arranque. Une el tema (`provideTheme`) y la i18n (`provideI18n`).
- `app/app.ts`: el componente raíz (`dbm-root`). Arma el layout base con `dbm-app-shell`, el aviso de error inesperado y
  el título de la ventana. Ver [Layout base](#layout-base).
- `app/errors/`: el manejo global de errores del renderer. Ver [Manejo de errores](#manejo-de-errores).
- `app/i18n/`: Transloco con el catálogo de `src/backend/shared/i18n/`, mensajes ICU y `es-AR` por defecto. Ver
  [`../backend/shared/i18n/README.md`](../backend/shared/i18n/README.md).
- `app/theme.ts` y `app/theme/`: los tokens de diseño. `theme.ts` es la única fuente de tokens.
- `styles.css`: estilos globales. Solo leen tokens; no tiene colores ni tamaños sueltos. Incluye el movimiento reducido
  y el aviso de arranque fallido. Ver [Movimiento reducido](#movimiento-reducido).
- `shared-ui/atoms/button/`: el átomo `dbm-button`, con la variante `primary` o `secondary`.
- `shared-ui/molecules/problem-message/`: la molécula `dbm-problem-message` (§27.4). Ver [Componentes de shared-ui](#componentes-de-shared-ui).
- `shared-ui/templates/app-shell/`: la plantilla `dbm-app-shell` del layout base (§27.3).
- `shared-ui/organisms/` y `features/` están vacíos (solo `.gitkeep`). Llegan con las features de UI.
- Fuente Inter: `@fontsource/inter` (400, 500 y 600) en la lista `styles` de `angular.json`. No hay CDN.

El simulador del IPC todavía no existe, porque no hay canales de IPC implementados. Nace en 001 T020, junto con el cliente
`app/tauri-bridge.ts`, y empieza con `app:getInfo`. Los contratos del IPC ya están en
`src/backend/shared/contracts/ipc.ts`. Hasta entonces, la pantalla no habla con el backend.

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

## Layout base

`dbm-app-shell` (`shared-ui/templates/app-shell/`) dibuja el esqueleto de §27.3. Todo el contenido entra por ranuras:

| Ranura | Dónde se dibuja | Qué va |
|---|---|---|
| `[dbmShellTop]` | `header` (landmark `banner`) | barra superior |
| `[dbmShellNav]` | barra lateral `nav`, colapsable | entradas de navegación |
| sin selector | `main` (`tabindex="-1"`, id `dbm-main-content`) | cuerpo de la vista |
| `[dbmShellActions]` | barra fija al pie del `main` | acciones; sin nada proyectado, queda con `display: none` |

Entradas: `skipLinkLabel`, `navLabel` y `toggleLabel` son obligatorias y llegan ya traducidas. `contentId` (por defecto
`dbm-main-content`, también si llega vacío) es el destino del enlace «Saltar al contenido». `collapsed` es un `model`: se
enlaza con `[(collapsed)]`. Con textos largos, la barra lateral no pasa de la mitad del ancho y los textos se parten: la
página no se desplaza en horizontal.

- El enlace «Saltar al contenido» es el primer elemento del orden de Tab.
- Hay una sola `dbm-app-shell` por documento: `contentId` tiene que ser único.
- Para devolver el foco al contenido (por ejemplo al cerrar un aviso), llamá a `focusContent()` desde el componente
  padre con una consulta de vista.

El uso de referencia es la plantilla de `App` (`app/app.ts`).

## Manejo de errores

`provideErrorHandling()` (`app/errors/provide-error-handling.ts`) está en `app.config.ts`. Registra `AppErrorHandler` como
`ErrorHandler` de Angular y los oyentes de `error` y `unhandledrejection` de la ventana.

Qué pasa con un error sin atrapar:

- Si la raíz todavía no dibujó, la página se reemplaza por el aviso de arranque fallido (`showBootFailure`, con los textos
  de `errors.boot`). `main.ts` usa el mismo aviso si `bootstrapApplication` rechaza.
- Si la raíz ya dibujó, aparece `UnexpectedErrorNotice`: un solo aviso, aunque el error se repita. «Cerrar aviso» cierra
  el aviso y devuelve el foco al contenido.
- La consola recibe una línea `dbm: unhandled error kind=… code=… count=n` en las ocurrencias 1, 2, 4, 8… Un bucle deja
  O(log n) líneas.

El aviso no trae «Reintentar» ni «Ver detalle técnico» de §27.4: no hay operación que repetir, y el detalle puede citar datos
o secretos.

Qué **no** sale a pantalla ni a la consola: el mensaje, la pila ni la causa del error. Pueden citar rutas, valores de filas o
secretos. Para reproducir un error se usan las herramientas de desarrollo.

El aviso va primero y el diagnóstico después, cada uno aislado: si escribir la línea falla, el aviso igual aparece, la
línea se pierde y se vuelve a intentar en la próxima ocurrencia que corresponde (2, 4…); una falla puntual no deja de
avisar los errores siguientes. Si mostrar el aviso de
la raíz falla, se cae al de arranque fallido. `kind` solo toma valores de una lista cerrada (los tipos nativos de
JavaScript y `DOMException`) y `code` solo un código de Angular (valor absoluto hasta 9999); cualquier otro valor, o uno
que lanza al leerlo, queda fijo (`Error`, `-`).

Todavía no hay canal al backend: `ERROR_DIAGNOSTICS` escribe en la consola.

## Movimiento reducido

`styles.css` tiene una regla `@media (prefers-reduced-motion: reduce)` (§27.8). Quita animaciones y transiciones en todo el
documento, incluidas las de Angular Material: duración cero, sin repetición y sin scroll suave. No hace falta un parámetro
por componente. La regla no tiene excepciones: si una animación tiene que seguir con movimiento reducido, hay que cambiar
esa regla y dejarlo escrito acá.

## Componentes de shared-ui

- `atoms/`: `dbm-button`, ver la sección de abajo.
- `molecules/problem-message/`: `dbm-problem-message`. Muestra un problema con «Qué pasó / Por qué puede ser / Qué hacer»
  (§27.4). La entrada `text` (`ProblemText`) es obligatoria y ya trae los textos traducidos. Las acciones van por `ng-content`:

  ```html
  <dbm-problem-message [text]="texto">
    <dbm-button (pressed)="cerrar()">{{ 'errors.dismiss' | transloco }}</dbm-button>
  </dbm-problem-message>
  ```

  `cerrar()` es un método de ejemplo del componente que usa la molécula. La molécula no fija `role`: quien la usa decide si es
  un aviso (`role="alert"`) o un mensaje en línea.
- `templates/app-shell/`: el layout base de arriba.
- `organisms/`: vacío. Cada nivel compone solo los niveles inferiores, y ningún componente de `shared-ui` conoce el dominio
  ni inyecta stores o Facades.

### Cómo sumar un componente

1. Confirmá que no conoce el dominio (motores, planes, corridas, tablas). Si lo conoce, va en `features/<feature>/`.
2. Elegí el nivel: `atoms/`, `molecules/`, `organisms/` o `templates/`. Solo compone su nivel y los de abajo. Creá la carpeta `shared-ui/<nivel>/<nombre>/`.
3. Escribí el componente con `changeDetection: ChangeDetectionStrategy.OnPush`. Datos por `input()` o `model()`, avisos por `output()`, contenido por `ng-content`. Dentro de `src/`, importá solo de `shared-ui`: los textos llegan ya traducidos desde afuera.
4. Poné el spec en la misma carpeta. Renderizalo con `TestBed.createComponent` (directo o dentro de un anfitrión) y probá entradas, salidas, estados, teclado y `axe-core`. Como ejemplo, `atoms/button/button.spec.ts`.
5. Corré `npm run test:components`, `npm run lint`, `npm run depcruise` y `npm run check:forbidden`.

Vale lo mismo para una directiva o un pipe (sin el `OnPush`; un pipe se puede probar con `new`). Las reglas exactas están en [`scripts/README.md`](../../scripts/README.md#componentes-de-shared-ui-fr-041).

## Cómo correrla

- `make dev-web`: sirve la app en `http://127.0.0.1:4200`, dentro de Docker. El puerto se publica solo en `127.0.0.1`.
- `npm run dev:web`: lo mismo (`ng serve`) fuera de Docker, en localhost. Necesita Node 24.21.0 y `npm ci` previo.

## Cómo probarla

- `npm run test:components`: corre `ng test` con cobertura y los umbrales de `angular.json`. Solo toma `src/frontend/**/*.spec.ts`.
- `make test-e2e-web`: abre la app en Chromium contra `make dev-web` y revisa consola, red y axe-core, en claro y en oscuro.
  La CSP estricta se prueba aparte, sobre el build de producción. Detalle en
  [`documentation/pruebas.md`](../../documentation/pruebas.md#prueba-web-en-chromium).
- `make verify` corre `npm run test:components`. La prueba en Chromium no entra en `make verify`: se corre aparte con `make test-e2e-web`.
