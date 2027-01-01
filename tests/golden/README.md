# `tests/golden/`

**Para quién**: quien cambia un vector compartido o escribe una suite que lo lee. Supone saber JSON, qué es un hash
SHA-256 y cómo corre una suite de pruebas en el repositorio. Origen: 001 FR-028.

Un vector dorado es un caso con entrada y salida esperada que varios lenguajes comparten. Cada juego vive en un solo
archivo, `tests/golden/<juego>.json`, y ninguna suite guarda copias propias. Si cada lenguaje tuviera su copia, un
cambio en una no llegaría a las otras y las suites dejarían de probar lo mismo.

## Archivos

| Archivo | Qué es |
|---|---|
| `<juego>.json` | Un juego de vectores. Hoy existe `framing.json`, de `lib/framing`. |
| `golden.schema.json` | Esquema común (JSON Schema 2020-12) para leer cualquier juego desde cualquier lenguaje. |
| `golden.versions.json` | Manifiesto con la huella de cada versión publicada de cada juego. |

## Formato de un juego

Cada juego es un objeto con exactamente estos campos (`additionalProperties: false`):

- `schemaVersion`: `1`, la versión del esquema.
- `goldenSet`: el nombre del juego, igual al nombre del archivo sin `.json`. Solo minúsculas, dígitos y guiones sueltos
  (`^[a-z0-9]+(?:-[a-z0-9]+)*$`), y no un nombre de dispositivo de Windows (`con`, `prn`, `aux`, `nul`, `com0` a `com9`,
  `lpt0` a `lpt9`), porque ese archivo no existe en Windows.
- `version`: entero mayor o igual que 1. Sube con cada cambio de un vector.
- `description`: texto no vacío que dice qué contrato fijan los vectores. Cambiarlo no exige subir la versión.
- `vectors`: arreglo no vacío de objetos `{ name, input, expected }`. `name` es único dentro del juego. `input` y
  `expected` tienen la forma que define el juego.

Los bytes van en hexadecimal en minúscula. Ejemplo de un vector de `framing.json`:

```json
{
  "name": "empty payload",
  "input": { "magic": "ff44424d", "maxPayloadBytes": 4, "stream": "ff44424d00000000" },
  "expected": { "payloads": [""], "error": null }
}
```

## Cómo lo lee cada lenguaje

- **TypeScript**: `readGoldenSet(name, version)`, en `tests/support/golden.ts`. Valida el sobre con Zod, comprueba que
  `goldenSet` coincida con el nombre del archivo y que ningún `name` se repita. También rechaza las claves repetidas
  (ver abajo) y que `version` no sea la que la suite espera. Cualquiera de esos casos lanza con el motivo. La forma de
  `input` y `expected` la valida cada suite: `tests/unit/lib/framing/framing.golden.test.ts` lo hace con su propio esquema.
- **Go, Java y Rust**: leen el mismo archivo y se rigen por `golden.schema.json`. Hoy no hay ninguna suite de esos
  lenguajes que lo lea. Llegan con 011 T026 (Go), 014 T006 (Java) y la salida del PDF en Rust (002 T023). Hasta
  entonces, la igualdad entre lenguajes no está probada.

**Claves repetidas.** Un juego no puede repetir una clave dentro de un mismo objeto. `JSON.parse` se queda con la última,
`serde_json` en Rust falla y otros parsers se quedan con la primera. El mismo vector significaría cosas distintas según
el lenguaje. `readGoldenSet` lo rechaza con `firstDuplicateKey` (`tests/support/json-keys.ts`). El control
`check:forbidden` no lo mira, porque lee el manifiesto con `JSON.parse`.

## Manifiesto `golden.versions.json`

El manifiesto guarda, por juego y por versión, la huella SHA-256 de `JSON.stringify(vectors)`:

```json
{
  "description": "…",
  "sets": {
    "framing": {
      "1": "<sha256 de la versión 1>"
    }
  }
}
```

Reglas:

- **Solo crece.** Las entradas de versiones anteriores no se tocan. Reescribir una huella vieja se ve en el diff.
- **La huella sale del JSON ya parseado.** No depende del fin de línea ni de la sangría del archivo. Sí depende del
  orden de las claves dentro de cada vector, porque `JSON.stringify` lo respeta: reordenar claves de un vector cambia la
  huella y exige una versión nueva.
- **La huella no mira `description`.** Cambiarla no exige subir la versión.

## Cómo cambiar un vector

1. Cambiá el vector en `tests/golden/<juego>.json` y subí `version` en uno.
2. Corré `npm run check:forbidden`. El control `golden-version-unregistered` informa la entrada que falta, con la huella
   nueva, en el mensaje.
3. Agregá esa entrada en `golden.versions.json`, con la versión nueva. No toques las anteriores.
4. Actualizá la versión que fija cada suite que lee el juego. En TypeScript es el segundo argumento de
   `readGoldenSet`; hoy está en `FRAMING_VERSION`, en `tests/unit/lib/framing/framing.golden.test.ts`. Si no la
   actualizás, la suite falla con el motivo.
5. Corré `make test-unit` y `npm run check:forbidden`. Antes de fusionar, `make verify` completo.

Si el vector cambia y la versión no, `check:forbidden` falla con `golden-version-unchanged`. Las reglas de ese control,
y la de JSON de juego fuera de esta carpeta, están en «Vectores dorados (`golden-*`)» de `scripts/README.md`.
