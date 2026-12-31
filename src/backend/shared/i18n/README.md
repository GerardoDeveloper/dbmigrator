# shared/i18n

**A quién va dirigido**: a quien agrega o cambia un texto de la interfaz.
**Qué supone**: saber qué es una clave anidada en JSON y lo básico de mensajes ICU (`{n, number}`).

## Qué hay

- `es-AR.json`: el catálogo único del idioma por defecto. Todo texto nuevo entra acá.
- `en.json`: vacío a propósito (`{}`). El inglés está preparado, pero no tiene traducciones en v1. Lo que falta cae en `es-AR`.

## Quién lo usa

- El renderer, por `src/frontend/app/i18n/catalog-loader.ts`, que importa cada catálogo como módulo.
- Los reportes y la ayuda van a leer el mismo catálogo, según el comentario de `catalog-loader.ts`. Hoy no lo leen.

## Reglas

- Un solo catálogo por idioma: los textos de la interfaz salen de aquí, no de las plantillas.
- Los mensajes son ICU (`intl-messageformat`). El formato de números y fechas sale del idioma activo: `{n, number}` agrega
  el separador de miles; `{n}` solo lo muestra sin separador.
- Los mensajes no llevan HTML: el traductor trata las etiquetas como texto.
- `en.json` se queda vacío mientras v1 sea solo es-AR (NC-010.2). Lo que falta en `en` cae en `es-AR`.
- Ninguna clave de `en.json` puede faltar en `es-AR.json`: sería un texto sin fuente. La prueba
  `src/frontend/app/i18n/catalog-parity.spec.ts` lo exige, y también que cada hoja de los dos catálogos sea un texto no
  vacío. Para sumar una clave en `en`, primero tiene que existir en `es-AR`.

Cómo sumar un texto y cómo se formatea en la UI: [`src/frontend/README.md`](../../../frontend/README.md#textos-i18n).
