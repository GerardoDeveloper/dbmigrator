# ADR-0033: Mensajes ICU sin `eval` en la UI

> Para quién: quien toque la i18n o la CSP del WebView. Supone haber leído NC-010.4 (`documentation/specs/010-experiencia-de-usuario/spec.md`) y FR-004 de la feature 012.

**Estado**: Propuesto, por ratificar por Gerardo · **Fecha**: 2026-12-29 · **Feature**: 010, tarea T002

## Contexto

NC-010.4 fijaba Transloco con su complemento de MessageFormat (`@jsverse/transloco-messageformat`) para la UI, e `intl-messageformat` para `core`.

Al implementar T002 se midió esto:

- El complemento 8.4.1 usa `@messageformat/core` 3.4.1. Su `compile` llama a `new Function(...)` en cada mensaje (`lib/messageformat.js:136`).
- Con una CSP sin `unsafe-eval`, la pantalla no se dibuja: `EvalError` y violación `script-src eval`.

La CSP del WebView no permite `eval`:

- 012 FR-004, fila «CSP estricta»: «CSP de Tauri en `tauri.conf.json` (misma política de §10.1; NC-001.7 [...])».
- La política de §10.1 declara `script-src 'self'`, sin `unsafe-eval` (`specs/001-fundacion-plataforma/implementation-details/hardening-electron-y-cadena-de-suministro.md`).
- 001 FR-015 obliga al shell a aplicar la tabla FR-004 de la 012.
- ADR-0007 midió en Linux x64 que `eval` queda bloqueado.

El problema en una oración: hay que formatear mensajes ICU en el WebView sin generar código en ejecución.

## Opciones

1. **Agregar `unsafe-eval` a la CSP.** Descartada: baja la seguridad del WebView para resolver un detalle de i18n.
2. **Precompilar los mensajes en el build.** Descartada: suma un paso, archivos generados y un control de que estén al día. La UI y `core` usarían formatos distintos del mismo catálogo.
3. **Cambiar de librería de i18n.** Descartada: cambia lo que fija la spec y no hace falta, porque el problema es solo del complemento.
4. **Traductor propio sobre `intl-messageformat`.** Elegida.

## Decisión

Transloco sigue. El complemento de MessageFormat no se instala.

`IcuTranspiler` (`src/frontend/app/i18n/icu-transpiler.ts`) implementa el puerto `TranslocoTranspiler` sobre `intl-messageformat` 13.1.0 (BSD-3-Clause). Es la librería que NC-010.4 ya fija para `core`.

Patrón: Adapter, porque adapta una librería externa a un puerto de Transloco.

El contrato:

- Un texto del catálogo se interpreta como mensaje ICU con el idioma activo, sin evaluar código.
- Las etiquetas se tratan como texto (`ignoreTag`).
- Los parámetros son primitivos o `Date`. Un objeto lanza un error.
- Un mensaje mal escrito o un parámetro que falta lanzan un error. No se muestra texto a medias.
- Guarda un formateador por mensaje del idioma activo y los borra al cambiar de idioma.

```json
{ "tables": "{count, plural, one {# tabla} other {# tablas}}" }
```

## Consecuencias

- La CSP no cambia. `tests/e2e/csp.spec.ts` prueba el build de producción en Chromium con una CSP sin `unsafe-eval` ni `unsafe-inline`. Chromium no es el WebView real.
- UI y `core` comparten librería y sintaxis. Para dar el mismo texto, `core` tiene que usar la misma versión, el mismo idioma e `ignoreTag`. El formato de números y fechas sale además del `Intl` de cada entorno (WebView y Node), así que no está garantizado que coincida byte a byte.
- Los parámetros se escriben con sintaxis ICU (`{nombre}`), no con la interpolación `{{nombre}}` de Transloco.
- Con `en` activo y su catálogo vacío, el texto cae en es-AR, pero los números se formatean con el `Intl` de `en`, hasta que haya traducción.
- El proyecto mantiene un Adapter chico con sus pruebas.

## Condición de revisión

Revisar si el complemento de Transloco pasa a formatear sin `eval`, o si `intl-messageformat` deja de mantenerse.
