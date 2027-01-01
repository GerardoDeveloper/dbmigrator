# `lib/file-name`

**Para quién**: quien arma un nombre de archivo a partir de un texto que no controla (un nombre de tabla, una etiqueta
de exportación, un texto que escribió una persona). Supone conocer UTF-8, la normalización Unicode NFC y qué nombres
reserva Windows.

`sanitizeFileName(name)` convierte un solo componente de ruta (no una ruta completa) en un nombre que Linux y Windows
aceptan. No mira la plataforma: la misma entrada da el mismo nombre en los dos sistemas. Es un módulo genérico de
`src/backend/lib/` (015 FR-042): no conoce la app.

## Qué garantiza

Para cualquier entrada, incluida la vacía, la salida:

- No es vacía. Un nombre que quedaría vacío, `.` o `..` pasa a `_` (`FILE_NAME_REPLACEMENT`).
- Está en NFC: el mismo nombre escrito compuesto o descompuesto da los mismos bytes.
- Ocupa como mucho 255 bytes UTF-8 (`MAX_FILE_NAME_BYTES`). Corta entre caracteres, nunca en medio de uno.
- No tiene `"`, `*`, `/`, `:`, `<`, `>`, `?`, `\` ni `|`, controles C0, DEL ni C1, marcas bidi ni sustitutos sueltos.
  Cada uno pasa a `_`. Las marcas bidi van prohibidas porque pueden ocultar la extensión real de un archivo.
- No termina en punto ni en espacio, porque Windows los descarta.
- No es un nombre reservado de Windows: `CON`, `PRN`, `AUX`, `NUL`, `CONIN$`, `CONOUT$`, `COM0` a `COM9` y `LPT0` a
  `LPT9`, con o sin extensión, en cualquier caja, y con `¹`, `²` o `³` como sufijo. Si lo es, le antepone `_`.
- Es idempotente: un nombre que ya cumple todo vuelve igual.
- Cuesta O(1) en tiempo y memoria respecto del largo de la entrada (ver «Por qué recorta antes de NFC»).

## Qué no garantiza

- **No promete unicidad.** `a<b` y `a>b` dan el mismo nombre, `a_b`. Y `cafe` con acento descompuesto da el mismo nombre
  que con acento compuesto. Si dos entradas no pueden chocar, agregá un identificador tuyo (un `RunId`, un número de
  secuencia) antes o después del nombre. La función no sabe qué es único en tu caso.
- No valida una ruta: `/` se reemplaza como cualquier otro carácter prohibido.
- No mira si el archivo ya existe en disco.
- No cambia mayúsculas ni minúsculas.

## Por qué recorta antes de NFC

El tope de 255 bytes es el de un componente en ext4, APFS y NTFS. NFC puede agrandar o achicar el texto, y reordenar
una tira de marcas combinantes cuesta cuadrático en su largo. Por eso la función toma solo las primeras 2040 unidades
UTF-16 (`MAX_FILE_NAME_BYTES * 2 * 4`) antes de normalizar. Con ese tope, el corte de 255 bytes cae siempre dentro de
lo ya normalizado, y una salida nunca pasa de 255 unidades, así que sanear dos veces da lo mismo.

Consecuencia: una entrada muy larga se corta antes de NFC. Solo cambia el resultado si una misma secuencia de marcas
cruza esa zona, algo que un nombre real no tiene.

## Uso

Los ejemplos salen de la prueba de tabla `tests/unit/lib/file-name/file-name.test.ts`:

```ts
import { sanitizeFileName } from '@lib/file-name';

sanitizeFileName('report.csv'); // 'report.csv'
sanitizeFileName('a<b>c:d"e/f\\g|h?i*j'); // 'a_b_c_d_e_f_g_h_i_j'
sanitizeFileName('NUL.txt'); // '_NUL.txt'
sanitizeFileName('name. . '); // 'name'
sanitizeFileName(''); // '_'
sanitizeFileName('cafe\u0301'); // 'caf\u00e9' (NFC)
```

## Dónde se usa

Hoy ningún módulo lo importa. Los archivos de log de 001 T046 no lo usan: el nombre sale del proceso (una lista fija),
de la fecha UTC y de un `runId` que los logs validan como UUID v7 antes de armar la ruta (`parseIdentifier('RunId')`).
Un UUID v7 ya cumple todo lo que exige esta función, así que pasarlo por `sanitizeFileName` no cambiaría nada. Lo va a
usar el código que arme un nombre a partir de texto libre, como las exportaciones de 002 T025 (pendiente).

## Pruebas

`tests/unit/lib/file-name/`: tabla de casos, propiedades, prueba de escala y prueba adversarial. Para correrlas:

```bash
make test-unit
```
