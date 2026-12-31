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
- `app/keyboard/`: el catálogo único de atajos (`shortcuts.ts`), el servicio `KeyboardShortcuts` y el puente que conecta
  `dbm-tabs` con los atajos (`tab-shortcuts.ts`). Ver [Atajos de teclado](#atajos-de-teclado). Hoy solo las pestañas
  registran manejadores; la pantalla «Ayuda → Atajos» y la parada de emergencia llegan después (ver esa sección).
- `app/i18n/`: Transloco con el catálogo de `src/backend/shared/i18n/`, mensajes ICU y `es-AR` por defecto. Ver
  [`../backend/shared/i18n/README.md`](../backend/shared/i18n/README.md).
- `app/theme.ts` y `app/theme/`: los tokens de diseño. `theme.ts` es la única fuente de tokens.
- `styles.css`: estilos globales. Solo leen tokens; no tiene colores ni tamaños sueltos. Incluye el movimiento reducido
  y el aviso de arranque fallido. Ver [Movimiento reducido](#movimiento-reducido).
- `app/charts/`: gráficos de Apache ECharts: la directiva `dbmChart`, `provideCharts()` y el tema. Ver [Gráficos](#gráficos).
- `shared-ui/atoms/`: `dbm-button` (variante `primary` o `secondary`), `dbm-icon` (ver [Íconos](#íconos)), `dbm-skeleton` y la
  directiva `dbmFocusFallback`.
- `shared-ui/molecules/`: `dbm-problem-message` (§27.4), `dbm-empty-state` y `dbm-loading-state`.
- `shared-ui/organisms/error-state/`: `dbm-error-state`, el estado de error completo (§27.4).
- `shared-ui/organisms/tabs/`: `dbm-tabs` y la directiva `dbmTab`, las pestañas numeradas (010 FR-013). Ver
  [Pestañas numeradas](#pestañas-numeradas).
- `shared-ui/templates/app-shell/`: la plantilla `dbm-app-shell` del layout base (§27.3).
- `features/` está vacío (solo `.gitkeep`). Llega con las features de UI. Ver [Componentes de shared-ui](#componentes-de-shared-ui).
- `gallery/`: la galería de componentes, solo para desarrollo y pruebas. No entra en el build de la app. Ver
  [Galería de componentes](#galería-de-componentes).
- Fuente Inter: `@fontsource/inter` (400, 500 y 600) en la lista `styles` de `angular.json`. No hay CDN.
- Fuente de íconos Material Symbols Outlined: `@material-symbols/font-400/outlined.css` en la misma lista `styles`. Tampoco hay CDN.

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
- **Textos**: todo texto de interfaz sale del catálogo. La regla `dbm/no-literal-text` lo controla en `npm run lint`; ver
  [Textos (i18n)](#textos-i18n).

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

El token `--dbm-color-skeleton` es el bloque gris del skeleton. Usa el tono 50 en claro y 60 en oscuro de la paleta
neutra-variante, y la prueba exige 3:1 contra `--dbm-color-background` (WCAG 2.2, componente gráfico §27.8). El motivo es
que, en los primeros 2 s de una carga, el skeleton es lo único que muestra que la vista trabaja. La prueba de
`app/theme.adversarial.spec.ts` lo repite sobre las superficies de Material y comprueba que el extremo de la pulsación
(`--dbm-color-text-muted`) tenga más contraste que el bloque en reposo.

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

**La regla `dbm/no-literal-text`** (ESLint, `npm run lint`) falla si una plantilla, un `host` o un campo de texto escribe un
texto con letras que no sale del catálogo. Un símbolo o un número solo pasa (`·`, `→`, `12`). Qué cuenta como texto, qué
no se revisa y las exclusiones están en [`scripts/README.md`](../../scripts/README.md#textos-visibles).

## Átomo `dbm-button`

```html
<!-- `guardar()` es un método de ejemplo del componente que usa el átomo; el texto ya viene traducido. -->
<dbm-button variant="primary" (pressed)="guardar()">{{ 'errors.dismiss' | transloco }}</dbm-button>
```

- `variant`: `primary` (la acción principal de la vista, una sola) o `secondary` (por defecto).
- `pressed` sale con el clic, Enter o Espacio, como cualquier `<button>`. No tiene antirrebote: cada activación habilitada
  emite. Quien usa el átomo decide si ignora las repetidas.
- `disabled`: no emite `pressed`. Queda en el orden de Tab con `aria-disabled`, para que el teclado llegue a él.
- Siempre es `type="button"`: Enter dentro de un campo no lo dispara.

## Íconos

`dbm-icon` (`shared-ui/atoms/icon/`) dibuja un símbolo de Material Symbols Outlined con `mat-icon`. Su fuente la sirve la
propia app (ver `angular.json`), así que el ícono no depende de la red.

```html
<!-- `label` es un texto del catálogo. `errors.dismiss` existe en es-AR.json; en un caso real, usá la clave que describa el ícono. -->
<dbm-icon name="database" />
<dbm-icon name="warning" [label]="'errors.dismiss' | transloco" />
```

- **Decorativo por defecto.** Sin `label` (o con solo espacios) el ícono sale del árbol de accesibilidad (`aria-hidden`).
  Lo que significa lo dice el texto de al lado, como en un botón con texto.
- **Con etiqueta, es una imagen con nombre.** `label` pasa a ser `role="img"` y `aria-label`. Usala solo cuando el ícono
  es lo único que dice algo. El texto llega ya traducido, igual que en los demás átomos.
- **No es enfocable.** El teclado lo saltea.
- **Color.** El ícono toma el color del texto que lo rodea.
- **Cómo elegir el nombre.** `name` es el tipo `MaterialSymbol` de `@material-symbols/font-400`: la lista de los nombres
  válidos de esa versión. Usá el nombre exacto de esa lista (`arrow_forward`, no «flecha»). Hoy `tsconfig.web.json` no activa
  `strictTemplates`, así que el compilador no frena un nombre mal escrito en la plantilla: un nombre que no existe se
  dibuja como la palabra, y hay que revisarlo a mano.
- **Registro.** `provideIcons()` (en `app.config.ts`) deja Material Symbols como juego por defecto de `mat-icon`.

## Gráficos

Los gráficos usan Apache ECharts 6.1.0 con `ngx-echarts` 22.0.0 (`package.json`). Viven en `app/charts/`. Hoy solo la galería
los dibuja: ninguna pantalla de la app grafica todavía.

- **`dbmChart`** (`chart-host.ts`): directiva sobre el elemento que dibuja el gráfico. Envuelve `NgxEchartsDirective` y le
  agrega la carga diferida que se cancela si la vista se destruye. Entradas: `options`, `theme` e `initOpts`.
- **`provideCharts()`** (`provide-charts.ts`): configura `ngx-echarts`. `dbmChart` ya lo trae en sus `providers`, así que la
  página no lo registra. Si se pone en `app.config.ts`, la carga deja de cancelarse con la vista.
- **Carga diferida.** `echarts-setup.ts` es el chunk de ECharts: registra los módulos y el renderizador, y lo carga un
  `import()` la primera vez que una vista dibuja un gráfico. ECharts no entra en el arranque.
- **Renderizador SVG.** `CHART_INIT_OPTIONS` fija `renderer: 'svg'`, el único registrado. Funciona con la CSP del WebView.
- **`chartTheme(scheme)`** (`chart-theme.ts`): tema de ECharts con los colores del tema, resueltos con `resolveColor` de
  `app/theme.ts`. Las series toman los roles `primary`, `info`, `success`, `warning` y `danger`, en ese orden. El texto
  usa `text`, los rótulos de los ejes `text-muted` y las líneas `border`; el fondo es transparente.
- **Colores desde tokens, no `var()`.** ECharts no entiende variables de CSS, así que el tema lleva valores `#rrggbb`. Por
  eso el esquema lo elige la página: `preferredColorScheme()` (`color-scheme.ts`) da una señal que cambia en vivo con el
  esquema del sistema.
- **Etiqueta accesible.** `dbmChart` no pone `role` ni `aria-label`: quien lo usa los pone, con un texto del catálogo. La
  galería toma el suyo de `gallery/gallery.es-AR.json`. No se usa el componente ARIA de ECharts, porque su descripción
  automática sale en inglés o en chino.

```ts
// `scheme` y `theme` son campos del componente de la página. `opciones` y `initOpts` también; la clave es de ejemplo.
readonly scheme = preferredColorScheme();
protected readonly theme = computed(() => chartTheme(this.scheme()));
```

```html
<!-- Un gráfico necesita alto propio: la galería se lo pone con `block-size` en sus `styles`. La clave `reportes.grafico` es de ejemplo: agregala a es-AR.json antes de usarla. -->
<div dbmChart class="chart" role="img" [attr.aria-label]="'reportes.grafico' | transloco"
  [options]="opciones" [theme]="theme()" [initOpts]="initOpts"></div>
```

**Módulos registrados.** `echarts-setup.ts` registra `BarChart` (series `bar`), `GridComponent` (la cuadrícula de los ejes) y
`SVGRenderer`. El tipo de las opciones, `ChartOptions` (`provide-charts.ts`), lista los mismos componentes.

**Cómo sumar un tipo de gráfico o un componente:**

1. Importalo de `echarts/charts` o `echarts/components` y agregalo a `use([…])` en `echarts-setup.ts`.
2. Sumá su tipo de opciones a `ChartOptions` en `provide-charts.ts`. Sin eso, el compilador rechaza la opción.
3. No cambies el renderizador sin una decisión: SVG es el que prueba la CSP del WebView (`tests/e2e/gallery-chart.spec.ts`)
   y el que usa el reporte.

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
- `atoms/skeleton/`: `dbm-skeleton`, el bloque gris de carga. Ver [Estados de carga, vacío y error](#estados-de-carga-vacío-y-error).
- `atoms/focus-fallback/`: la directiva `dbmFocusFallback`, que no deja perder el foco. Ver la misma sección.
- `molecules/empty-state/`: `dbm-empty-state`. Ver la misma sección.
- `molecules/loading-state/`: `dbm-loading-state`. Ver la misma sección.
- `templates/app-shell/`: el layout base de arriba.
- `organisms/error-state/`: `dbm-error-state`, el estado de error completo. Ver la misma sección.
- `organisms/tabs/`: `dbm-tabs` y `dbmTab`, las pestañas numeradas. Ver [Pestañas numeradas](#pestañas-numeradas).

Cada nivel compone solo los niveles inferiores, y ningún componente de `shared-ui` conoce el dominio ni inyecta stores o
Facades. `loading-state` usa `skeleton`, `focus-fallback` y `button`; `error-state` usa `problem-message`, `button` y
`focus-fallback`.

### Estados de carga, vacío y error

Estos componentes dibujan los estados de §27.4. Ninguno sabe qué se carga ni de dónde sale el error: reciben textos ya
traducidos y avisan por salidas. La página (`features/<feature>/pages/`) es la que decide qué mostrar y qué hace con cada
salida.

#### `dbm-skeleton` (átomo)

```html
<dbm-skeleton [lines]="3" />
```

- Entrada `lines` (por defecto 1): cantidad de líneas que imita. Se normaliza a un entero entre 1 y 50
  (`SKELETON_MAX_LINES`); un valor que no es un número finito vale 1. Con más de una línea, la última mide el 60 %.
- Sin salidas ni ranuras. Es decorativo (`aria-hidden="true"`) y no tiene nada enfocable: lo que se carga lo dice el
  texto de `dbm-loading-state`.
- La pulsación corre solo con `prefers-reduced-motion: no-preference`. Con colores forzados, el fondo no se pinta y el
  bloque dibuja un borde `CanvasText`, para que la forma se vea igual.

#### `dbmFocusFallback` (directiva)

```html
<!-- `panel` es un contenedor que no desaparece; `abierto()` y `cerrar()` son métodos de ejemplo del componente. -->
<div #panel tabindex="-1">
  @if (abierto()) {
    <div [dbmFocusFallback]="panel">
      <dbm-button (pressed)="cerrar()">{{ 'errors.dismiss' | transloco }}</dbm-button>
    </div>
  }
</div>
```

- Entrada `dbmFocusFallback` (`HTMLElement`, obligatoria): el elemento que recibe el foco si la parte desaparece con el
  foco adentro. Si no es enfocable, tiene que llevar `tabindex="-1"`.
- Si la parte tenía el foco cuando se quita, el foco pasa al respaldo con `preventScroll`, sin mover la vista. Si el foco
  estaba en otro lado, no lo toca.
- Porqué existe: al quitar el nodo que tiene el foco, el navegador lo deja en `<body>`, y el lector de pantalla pierde
  el lugar (WCAG 2.4.3).

#### Política de foco de una página

La directiva cubre solo lo que tiene adentro. Si una página quita un estado entero (un `@if` que contiene una molécula u
organismo con el foco), el respaldo de la molécula sale con ella y el foco cae en `<body>`. Entonces la página pone su
propio `dbmFocusFallback` sobre un contenedor que se queda en la vista, con `tabindex="-1"`:

```html
<!-- `stage` no desaparece; `estado()`, `textoError` y `reintentar()` son de ejemplo. -->
<div #stage tabindex="-1">
  @if (estado() === 'error') {
    <dbm-error-state [dbmFocusFallback]="stage" [text]="textoError" [retryLabel]="'errors.retry' | transloco" (retry)="reintentar()" />
  }
</div>
```

Así lo hace `StateFlow` de la galería (`gallery/state-flow.ts`), y su prueba E2E comprueba que el foco queda en el
recuadro después de cada «Reintentar», «Cancelar» y «Cargar de nuevo». Un contenedor de respaldo no puede estar dentro
del estado que se quita.

#### `dbm-empty-state` (molécula)

```html
<!-- Las claves de ejemplo no existen en es-AR.json: agregalas antes de usarlas. -->
<dbm-empty-state [message]="'connections.empty' | transloco">
  <dbm-button dbmEmptyAction (pressed)="nuevaConexion()">{{ 'connections.new' | transloco }}</dbm-button>
</dbm-empty-state>
```

- Entrada `message` (obligatoria): la explicación, ya traducida.
- Ranura `[dbmEmptyIllustration]`: una ilustración decorativa. Va dentro de un contenedor `aria-hidden`, así que no lleva
  nada que el lector de pantalla tenga que anunciar.
- Ranura `[dbmEmptyAction]`: la acción, después del texto en el orden de Tab. Sin nada proyectado, la ranura no ocupa lugar.
- Sin salidas ni estado.

#### `dbm-loading-state` (molécula)

```html
<!-- `progreso()` y `cancelar()` son métodos de ejemplo del componente; la clave no existe en es-AR.json todavía. -->
<dbm-loading-state [message]="progreso()" [cancelLabel]="'loading.cancel' | transloco" (cancelRequested)="cancelar()" />
```

- Entrada `message`: qué se está haciendo, ya traducido. Por defecto, cadena vacía.
- Entrada `cancelLabel` (obligatoria): el texto de Cancelar, ya traducido. Es obligatoria porque toda carga se puede
  cancelar (§27.4). Con cadena vacía, la molécula no dibuja el botón.
- Salida `cancelRequested`: se emite con cada clic en Cancelar.
- Ranura por defecto: el skeleton con la forma del contenido. Sin nada proyectado, dibuja un `dbm-skeleton` de tres líneas.
- A los 2000 ms (`SLOW_LOADING_MS`) muestra `message` y, si `cancelLabel` no está vacío, el botón Cancelar. Antes de eso,
  la región de estado (`role="status"`) ya existe y vacía, para que el lector anuncie el texto cuando llega.
- El temporizador se arranca al crearse y se limpia al destruirse.

Lo que la página tiene que hacer:

- **Respaldo de foco propio si quita la molécula entera.** El botón Cancelar ya tiene `dbmFocusFallback` apuntando a la
  raíz de la molécula. Si la página quita la molécula con `@if`, esa raíz sale con ella, y el foco queda en `<body>`.
  Hay que poner otro elemento fijo de la página como respaldo.
- **Ignorar los clics repetidos de Cancelar.** La molécula no tiene una entrada para deshabilitar el botón, y
  `cancelRequested` se emite con cada clic. La página filtra las emisiones mientras la cancelación corre.

#### `dbm-error-state` (organismo)

```html
<!-- `textoError`, `detalle()`, `reintentar()` y `copiar()` son de ejemplo; `textoError` ya viene con los textos traducidos. -->
<dbm-error-state
  [text]="textoError"
  [retryLabel]="'errors.retry' | transloco"
  [detail]="detalle()"
  (retry)="reintentar()"
  (copyDetail)="copiar($event)"
/>
```

- Entrada `text` (`ProblemText`, obligatoria): los textos de «Qué pasó / Por qué puede ser / Qué hacer».
- Entrada `retryLabel` (obligatoria): el texto del botón Reintentar. Salida `retry`, sin datos.
- Entrada `detail` (`ErrorDetail`, opcional): `label` (el disparador), `copyLabel` y `text`. Sin detalle, o con un texto sin
  ningún carácter visible, la parte no aparece. Va en un `<details>` colapsado, que se abre con Enter o Espacio.
- Salida `copyDetail`: se emite con el texto del detalle al activar Copiar.
- No fija `role`. Es un mensaje en línea. Si el error es crítico, la página lo anuncia (`assertive` solo para críticos, §27.8).
- Si el detalle desaparece con el foco adentro, el foco pasa al organismo (`tabindex="-1"`).

Lo que la página tiene que hacer:

- **Copiar el detalle por la Facade.** El organismo no toca el portapapeles: emite el texto y la página lo copia con
  su Facade, que es la única E/S.
- **Frenar los Reintentar repetidos mientras la acción corre.** El organismo no tiene una entrada para deshabilitar
  Reintentar, y `dbm-button` emite en cada clic. La página ignora la salida `retry` mientras la acción está en curso,
  o saca el organismo y muestra `dbm-loading-state`.
- **Anunciar el error que reemplaza a la carga.** La región de `loading-state` se va con el componente, y el organismo no
  anuncia nada al aparecer. La página tiene que decirlo.

### Cómo sumar un componente

1. Confirmá que no conoce el dominio (motores, planes, corridas, tablas). Si lo conoce, va en `features/<feature>/`.
2. Elegí el nivel: `atoms/`, `molecules/`, `organisms/` o `templates/`. Solo compone su nivel y los de abajo. Creá la carpeta `shared-ui/<nivel>/<nombre>/`.
3. Escribí el componente con `changeDetection: ChangeDetectionStrategy.OnPush`. Datos por `input()` o `model()`, avisos por `output()`, contenido por `ng-content`. Dentro de `src/`, importá solo de `shared-ui`: los textos llegan ya traducidos desde afuera.
4. Poné el spec en la misma carpeta. Renderizalo con `TestBed.createComponent` (directo o dentro de un anfitrión) y probá entradas, salidas, estados, teclado y `axe-core`. Como ejemplo, `atoms/button/button.spec.ts`.
5. Corré `npm run test:components`, `npm run lint`, `npm run depcruise` y `npm run check:forbidden`.

Vale lo mismo para una directiva o un pipe (sin el `OnPush`; un pipe se puede probar con `new`). Las reglas exactas están en [`scripts/README.md`](../../scripts/README.md#componentes-de-shared-ui-fr-041).

## Atajos de teclado

El catálogo único está en `app/keyboard/shortcuts.ts` (`SHORTCUTS`). El servicio `KeyboardShortcuts`
(`app/keyboard/keyboard-shortcuts.ts`) despacha los `keydown` del documento a los manejadores registrados. Porqué un solo
catálogo: la lista de ayuda y el código salen de la misma fuente, y dos atajos con la misma combinación no pueden convivir
(el servicio lanza `RangeError` al armar su índice).

Cada atajo tiene un `id`, que también es la clave de su descripción en `keyboard.shortcuts.<id>` de
`src/backend/shared/i18n/es-AR.json`; una combinación (la tecla por `code` y `ctrl`, `alt`, `shift`); un ámbito (`page` o
`global`); y, si corresponde, `repeatable`.

Reglas que aplica el servicio:

- La combinación es exacta y se reconoce por `KeyboardEvent.code`, así no depende de la distribución del teclado.
  `Ctrl+2` no dispara con `Ctrl+Shift+2` ni con `Ctrl+Alt+2`.
- `Meta` y `AltGraph` nunca disparan un atajo. Así `AltGr+2` («@» en teclados latinos) no cambia de pestaña: en Windows
  llega como `Ctrl+Alt` y en Linux como `AltGraph`.
- Un atajo `page` no actúa durante la composición de texto (`isComposing`) y, con un modal abierto, solo actúa dentro del
  modal. Un atajo `global` actúa siempre (FR-012, H-06).
- Cuenta como modal abierto un `cdk-dialog-container` o `mat-dialog-container` (los contenedores de los diálogos de
  Angular CDK y Material, que no ponen `aria-modal`), o un elemento visible con `aria-modal="true"`. Un `<dialog>` nativo
  no se detecta: no se usa en el proyecto. Los paneles de `mat-select` y `mat-menu` no cuentan.
- Una tecla mantenida solo repite los atajos con `repeatable: true` (hoy, `Ctrl+Tab` y `Ctrl+Shift+Tab`). Los demás se
  capturan sin llamar al manejador, así «Siguiente» no salta pasos.

### Registrar un manejador

El patrón es el de `TabGroups.add` (`app/keyboard/tab-shortcuts.ts`), que tiene su prueba en `tab-shortcuts.spec.ts`.
El dueño (`owner`) es un `DestroyRef`, y el elemento (`element`) es el del propio componente:

```ts
// `search` es un id del catálogo. `abrirBuscador()` es un método de ejemplo del componente.
const shortcuts = inject(KeyboardShortcuts);
const owner = inject(DestroyRef);
const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

shortcuts.register(
  'search',
  () => {
    this.abrirBuscador();
    return true;
  },
  { owner, element },
);
```

`register` devuelve la baja. No hace falta llamarla: al destruirse `owner`, el registro se quita solo. Llamarla más de una
vez no hace nada.

- **`element`** (obligatorio): con un modal abierto, un atajo `page` solo actúa sobre los registros cuyo `element` está
  dentro del modal de más arriba. Es obligatorio para que olvidarlo no deje un atajo que enmudece sin aviso con cualquier
  diálogo abierto. Porqué: el diálogo acota la interacción, y un atajo de la página no debe tocar lo que queda detrás.
- **Lo que devuelve el manejador**: `true` significa que actuó. El servicio hace `preventDefault` y la tecla no sigue.
  `false` significa que no actuó (por ejemplo, `Ctrl+5` en un grupo de tres pestañas). La tecla sigue su curso y el
  navegador o el campo la reciben.
- El manejador recibe el modal de más arriba (o `null` si no hay ninguno, o si el atajo es `global`).
- Si un atajo tiene varios registros, actúa el último que su ámbito permite (la vista más reciente).

### Cómo sumar un atajo

1. Agregá el `id` al tipo `ShortcutId` y su entrada a `SHORTCUTS` en `shortcuts.ts`. La combinación no puede repetir otra
   de ningún ámbito, y no debe pisar `Ctrl+C`, `Ctrl+V`, `Ctrl+X`, `Ctrl+Z`, `Ctrl+Y` ni `Ctrl+A`, que son de la edición de
   texto (FR-012). Como el catálogo no valida los `id`, revisá que sean únicos.
2. Agregá `keyboard.shortcuts.<id>` en `es-AR.json`. Si hace falta un número, usá `{n, number}` (como
   `keyboard.shortcuts.goToTab`).
3. Registrá el manejador en el componente, como arriba.
4. Declará el atajo en el control: en el componente, exponé `ariaKeyShortcuts(shortcutById('<id>').combo)` para
   `aria-keyshortcuts`, y `shortcutText(combo, translate)` para el tooltip. Son las funciones de `key-combo.ts` y
   `shortcuts.ts`.

### Parada de emergencia (pendiente)

La parada de emergencia no está en el catálogo todavía. La suma `009 T011` como atajo `global`, con la tecla por defecto
`Ctrl+Shift+F12`. Para eso, el token `SHORTCUT_CATALOG` (en `keyboard-shortcuts.ts`) ya es el punto de entrada: por
defecto vale `SHORTCUTS` y 009 T011 le agrega ese atajo. El servicio valida la combinación contra toda la lista. Hoy
`SHORTCUT_CATALOG` no tiene ese atajo, así que ningún control lo registra.

### Qué falta y qué no hace el navegador

- La pantalla «Ayuda → Atajos» y `Shift+F1` son de `010 T018`, Etapa 6. Hoy no hay manejador para `F1`, `Shift+F1` ni los
  de página (`Ctrl+Enter`, `Alt+←`, `Ctrl+K`, `Ctrl+,`). Solo las pestañas registran manejadores.
- En `make dev-web` (Chrome), el navegador puede quedarse con `Ctrl+1`…`Ctrl+9` antes que la página (NC-010.5). Por eso la
  prueba de pestañas (`tests/e2e/gallery-tabs.spec.ts`) despacha las teclas desde Playwright, que llegan a la página. En el
  WebView de Tauri no hay pestañas del navegador que usen `Ctrl+dígito`.

## Pestañas numeradas

`dbm-tabs` (`shared-ui/organisms/tabs/`) es el organismo de pestañas con número visible y atajo `Ctrl+N` (010 FR-013). Es
agnóstico: no conoce el servicio de atajos. La conexión con los atajos la hace la directiva `dbmTabShortcuts`, que está en
`app/keyboard/tab-shortcuts.ts`. Sin ella, el grupo no responde a `Ctrl+N` ni a `Ctrl+Tab`.

```ts
// En el componente de la página. `TAB_KEY_SHORTCUTS` y `TabShortcuts` salen de `app/keyboard/tab-shortcuts.ts`; ajustá la
// ruta relativa a tu archivo. `keys` declara el aria-keyshortcuts de las pestañas 1 a 9, desde el catálogo.
readonly keys = TAB_KEY_SHORTCUTS;
```

```html
<!-- Las claves de ejemplo no existen en es-AR.json: agregalas antes de usarlas. Ver gallery/tabs-demo.ts. -->
<dbm-tabs dbmTabShortcuts primary [label]="'connections.tabs' | transloco" [keyShortcuts]="keys">
  <ng-template dbmTab [label]="'connections.general' | transloco">…</ng-template>
  <ng-template dbmTab [label]="'connections.security' | transloco">…</ng-template>
  <ng-template dbmTab [label]="'connections.proxy' | transloco" disabled>…</ng-template>
</dbm-tabs>
```

Para usarlo, la página importa `Tabs` (`dbm-tabs`), `Tab` (`dbmTab`) y `TabShortcuts`, los tres desde sus archivos. Las
etiquetas llegan ya traducidas.

- **Contenido**: cada `<ng-template dbmTab [label]="…">` es una pestaña, y su contenido es el panel. Los paneles quedan
  vivos y solo se ocultan, así lo tipeado no se pierde al cambiar de pestaña.
- **Número y atajo**: solo las primeras 9 pestañas llevan número visible y `Ctrl+1`…`Ctrl+9`. La 10 en adelante se alcanza
  con las flechas o con `Ctrl+Tab`.
- **Teclado**: las flechas, `Inicio` y `Fin` mueven el foco sin activar. `Enter`, `Espacio` o el clic activan. Solo la
  pestaña activa queda en el orden de `Tab`.
- **`primary`**: `Ctrl+N` y `Ctrl+Tab` van al grupo que tiene el foco (el más interno, si hay anidados). Si el foco no
  está en ningún grupo, van al grupo `primary`. Debe haber a lo sumo uno por página. Con dos, ningún grupo responde a la
  tecla cuando el foco está fuera de los grupos, y el código no avisa.
- **Pestaña deshabilitada**: el atributo `disabled` la saca del clic, de `Enter`, de `Ctrl+N` y de las flechas. Si la
  pestaña activa se deshabilita, la activa pasa a la primera habilitada. Si el foco estaba en su panel, y ese panel queda
  oculto, el foco pasa a la lista (WCAG 2.4.3). Si `Ctrl+N` apunta a una pestaña deshabilitada, la tecla sigue su curso.
- **Con un modal abierto**: solo cuentan los grupos que están dentro del modal, igual que con los atajos de página.
- **Ejemplo de uso**: `gallery/tabs-demo.ts` arma dos grupos de este tipo, con una pestaña deshabilitada y uno de once
  pestañas. Su prueba E2E es `tests/e2e/gallery-tabs.spec.ts`.

Qué hay hoy: `dbm-tabs` solo lo usan la galería y las pruebas. Las pantallas de 002, 003 y 006 lo van a adoptar en sus
propias tareas de UI.

## Control de estilos sueltos

§27.2 prohíbe colores y tamaños sueltos en los componentes. `tests/unit/tooling/style-tokens.ts` es el verificador, y
`tests/unit/tooling/frontend-style-tokens.test.ts` lo aplica sobre todo `src/frontend`. Corre con `npm test` (proyecto
`unit`). Su prueba adversarial, `frontend-style-tokens.adversarial.test.ts`, comprueba que el control rechace lo que tiene
que rechazar.

Qué revisa:

- Los `styles` de cada `@Component` (con el parser de TypeScript, no con expresiones regulares) y las hojas `.css` y
  `.scss`. Los archivos `.spec.ts` no entran.
- Que toda propiedad `--dbm-*` o `--mat-sys-*` que se lea exista en `themeProperties()`. Un nombre mal escrito deja el
  valor vacío sin ningún error en el navegador.

Qué rechaza, porque no está en la lista de lo permitido:

- Colores: hexadecimales, `rgb()`, `hsl()`, `light-dark()` fuera del tema, colores con nombre (`red`, `gray`).
- Tamaños con unidad que no esté en la lista (`px`, `rem`, `em`, `ch`…). El cero sí pasa, con o sin unidad.
- Funciones que no están en la lista (`color-mix()`, degradados, filtros).
- Palabras que no están en la lista de palabras clave.

Qué permite:

- `var()` con su respaldo (el respaldo se revisa igual que el resto del valor), y `calc`, `min`, `max`, `clamp`,
  `minmax`, `fit-content`, `inset`.
- Porcentajes, tiempos (`s`, `ms`), fracciones de grilla (`fr`), ángulos (`deg`) y unidades de ventana (`vw`, `vh`, `vi`,
  `vb`, `dvh`, `dvw`).
- La caja de 1 px de «oculto a la vista» (`app-shell`), solo en `inline-size`, `block-size`, `width` y `height`.
- `thin`, `medium` y `thick`, solo en `border`, `outline` y `column-rule`.
- Los colores del sistema (`CanvasText`, `Highlight`…), solo dentro de `@media (forced-colors: active)`.
- Los nombres de `animation` y `animation-name`.

Porqué la lista está cerrada: un control que busca lo malo conocido se evade con cualquier alias nuevo. Por eso se
escribe lo permitido y el resto se rechaza (L-020). El control no es un intérprete de CSS: es un freno contra descuidos.

Cómo se amplía: si un valor nuevo es legítimo, se suma a la constante de `style-tokens.ts` que le corresponde (`UNITS`,
`FUNCTIONS`, `KEYWORDS`, `LINE_WIDTHS`, `SYSTEM_COLORS` o `HAIRLINE_PROPERTIES`). Después se agregan dos pruebas en
`frontend-style-tokens.adversarial.test.ts`: un caso que pase y uno que el control tiene que seguir rechazando. Un color
o un tamaño de diseño no va a la lista: va al tema (ver [Cómo sumar un token](#cómo-sumar-un-token)).

## Control de estilos en plantillas

`tests/unit/tooling/template-styles.ts` rechaza, en todo `src/frontend` que no sea de prueba, cualquier estilo en línea:

- `style="…"`, `[style]`, `[style.x]`, `[attr.style]` y `[ngStyle]` en una plantilla o en el `host` de un componente.
- `@HostBinding` que ponga estilo (`style`, `style.x` o `attr.style`), en un componente o una directiva.
- Un spread (`...`) dentro de `host`, porque el control no puede saber qué estilos trae.
- Un `<style>` o un `<link rel="stylesheet">` dentro de la plantilla.
- Una plantilla o un `host` que no es un literal, porque el control no lo puede leer.

Porqué: la CSP del WebView no tiene `unsafe-inline`, así que el navegador bloquea el `style` estático. Un valor calculado
(`[style.x]`) tampoco lo puede revisar el control de tokens. El estilo va en `styles`, que sí revisa
[Control de estilos sueltos](#control-de-estilos-sueltos), y se elige con clases.

Lo corre `tests/unit/tooling/frontend-template-styles.test.ts` con `npm test`. Las plantillas se leen con el parser de
`@angular/compiler` y los componentes con el de TypeScript. Una expresión regular línea por línea se evade con alias o saltos
de línea (L-010).

## Galería de componentes

La galería (`gallery/`) muestra cada componente de `shared-ui/` en sus estados, en claro y en oscuro, para revisarlo a
ojo y con axe-core antes de usarlo en una feature. Es solo de desarrollo y pruebas.

- **Qué muestra**: una sección por carpeta de `shared-ui/` (`button`, `icon`, `skeleton`, `focus-fallback`, `problem-message`,
  `empty-state`, `loading-state`, `error-state`, `tabs` y `app-shell`). Además, `chart-demo.ts` dibuja un gráfico de
  ECharts en claro y en oscuro (sección `gallery-chart`, ver [Gráficos](#gráficos)), y `state-flow.ts` recorre error → carga →
  vacío → carga, como lo haría una página, con la [política de foco](#política-de-foco-de-una-página) de la página.
- **Cómo se corre**: `make dev-gallery`, dentro de Docker, en `http://127.0.0.1:4200`. Usa el mismo puerto que `make dev-web`, así que no corren a la vez. Fuera de Docker, `npm run dev:gallery` (`ng serve --configuration gallery`), con `npm ci` previo.
- **No entra en el build de la app**: `ng build` compila `src/frontend/main.ts` a `dist/frontend`. La configuración
  `gallery` cambia la entrada, el `index.html` y la salida (`dist/gallery`). Nada fuera de `gallery/` la importa: la regla
  `gallery-dev-only` de `depcruise` lo rechaza.
- **Qué la controla**:
  - `tests/unit/tooling/gallery.test.ts` (`npm test`, proyecto `unit`): la configuración de la app no cambia, la galería
    importa cada componente, directiva y pipe exportado de `shared-ui/`, y `gallery-dev-only` rechaza el import desde la app.
  - `tests/e2e/gallery.spec.ts` (`make test-e2e-web`): una sección visible por carpeta, sin violaciones de axe-core y sin
    desplazamiento horizontal a 1024×700 y a 512×350, y el teclado con el foco. Arma su propio build de la configuración
    `gallery` y lo sirve desde el disco con la CSP estricta: no usa `make dev-web`. Ese build lo arma
    `tests/e2e/support/global-setup.ts` una sola vez, junto con el de producción, y una advertencia (`WARNING`) de `ng build` es falla.

### Cómo sumar un componente a la galería

1. Crealo en `shared-ui/<nivel>/<nombre>/` (ver [Cómo sumar un componente](#cómo-sumar-un-componente)).
2. Importalo en `gallery/gallery.ts`. Sin el import, `gallery.test.ts` falla.
3. Agregá su entrada en `SECTIONS` y su sección en la plantilla, con `id="gallery-<carpeta>"`. Sin esa sección,
   `gallery.spec.ts` falla.
4. Poné sus textos en `gallery/gallery.es-AR.json`, no en el catálogo de la app: la app no los muestra.
5. Corré `npm test` y `make test-e2e-web`.

## Cómo correrla

- `make dev-web`: sirve la app en `http://127.0.0.1:4200`, dentro de Docker. El puerto se publica solo en `127.0.0.1`.
- `npm run dev:web`: lo mismo (`ng serve`) fuera de Docker, en localhost. Necesita Node 24.21.0 y `npm ci` previo.
- `make dev-gallery`: sirve la galería de componentes dentro de Docker, en `http://127.0.0.1:4200`. Fuera de Docker, `npm run dev:gallery`
  (`ng serve --configuration gallery`). Ver [Galería de componentes](#galería-de-componentes).

## Cómo probarla

- `npm run test:components`: corre `ng test` con cobertura y los umbrales de `angular.json`. Solo toma `src/frontend/**/*.spec.ts`.
- `make test-e2e-web`: abre la app en Chromium contra `make dev-web` y revisa consola, red y axe-core, en claro y en oscuro.
  La galería (`tests/e2e/gallery.spec.ts`) no usa `make dev-web`: sirve su propio build desde el disco. La CSP estricta se
  prueba aparte, sobre el build de producción. Detalle en
  [`documentation/pruebas.md`](../../documentation/pruebas.md#prueba-web-en-chromium).
- `make verify` corre `npm run test:components`. La prueba en Chromium no entra en `make verify`: se corre aparte con `make test-e2e-web`.
