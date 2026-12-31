# `lib/framing`

**Para quién**: quien lee o escribe mensajes sobre una tubería de bytes (`stdin`/`stdout` de un proceso hijo). Supone
conocer `Uint8Array`, los flujos de Node y `AbortSignal`.

Enmarcado con prefijo de longitud: cada mensaje viaja como una trama con una marca fija, su largo y la carga. Es un
módulo genérico de `src/backend/lib/` (015 FR-042): no conoce la app ni el contenido de la carga; la marca y el tamaño
máximo los elige quien lo usa (012 FR-005, NC-012.6).

## Formato de la trama

Bytes en este orden, sin relleno ni separadores:

| Desplazamiento | Largo | Contenido |
|---|---|---|
| `0` | `m` | Marca fija (los `m` bytes que se pasan a `FrameFormat`, `m ≥ 1`) |
| `m` | `4` | Largo `L` de la carga: entero sin signo de 32 bits, **big-endian** |
| `m + 4` | `L` | Carga |

`L` va de `0` al máximo elegido (como mucho `2^32 − 1`). Una trama es inválida si un byte de la marca no coincide (se
detecta en ese mismo byte), si `L` supera el máximo (se detecta al completar la cabecera, antes de reservar memoria) o
si la fuente se cierra a mitad de una trama. Una trama inválida rompe el canal: el decodificador no se resincroniza y
repite el mismo error en cada llamada.

## Ejemplo en bytes

Con la marca de `engine-host/protocol.ts` (`FF 44 42 4D`, que es «DBM» en ASCII) y la carga `{}` (dos bytes, `7B 7D`),
la trama son diez bytes:

```text
ff 44 42 4d | 00 00 00 02 | 7b 7d
marca       | largo = 2   | carga
```

Como hex corrido: `ff 44 42 4d 00 00 00 02 7b 7d`.

El largo es un entero de 32 bits sin signo, con el byte más significativo primero. Por ejemplo, 300 bytes son
`00 00 01 2c` (1 × 256 + 44). Una carga de 0 bytes es válida: la trama son la marca y `00 00 00 00`.

Casos inválidos, con la misma marca:

- `7b 7d` (el texto `{}` sin trama): `FRAME_BAD_MAGIC` en el primer byte, porque `7b` no es `ff`.
- `ff 44 42 4d 01 00 00 01`, con el tope de 16 MiB de `MAX_FRAME_PAYLOAD_BYTES`: `FRAME_TOO_LARGE`. El largo son 16 MiB + 1 y se rechaza antes de reservar la carga.
- `ff 44 42 4d 00 00 00 02 7b`, y la fuente se cierra: `FRAME_TRUNCATED` al terminar.

Quien implemente el otro lado (el shell en Rust) tiene que leer estos bytes en este orden. Cambiar la marca, el orden o el
ancho del largo es un cambio de contrato entre `core`, `engine` y el shell (012 FR-005).

## Qué da

- `FrameFormat(magic, maxPayloadBytes)`: valida y guarda una copia de la marca y el máximo; `header(L)` arma la cabecera.
- `FrameDecoder`: `push(trozo)`, `next()` hasta `ok(undefined)` y `finish()` al cerrarse la fuente. Trozos de cualquier
  tamaño; entrega una copia de cada carga.
- `readFrames(fuente, formato, { onFrame, signal })`: lee una fuente asincrónica, espera a `onFrame` antes de pedir más
  bytes y termina con `ok` en un borde de trama o con el primer error. La señal corta también la espera de `onFrame`:
  un consumidor colgado no deja la lectura sin salida.
- `FrameWriter(destino, formato).write(carga, signal)`: escribe cabecera y carga juntas; si el destino pide `drain`,
  espera antes de escribir.

Errores, siempre como valor y solo con código: `FRAME_BAD_MAGIC`, `FRAME_TOO_LARGE`, `FRAME_TRUNCATED`,
`FRAME_ABORTED` y `FRAME_SOURCE_FAILED` (la fuente rechazó al entregar un trozo; el motivo se descarta porque puede citar
bytes). Al escribir, además, `FRAME_TOO_LARGE` si la carga supera el tope y `FRAME_SINK_CLOSED`. Un `FrameFormat` con una marca vacía o un máximo fuera de rango
lanza `RangeError`: es un error de configuración, no un caso esperado.

## Qué no hace

- No interpreta la carga (JSON, Protobuf o lo que sea lo decide quien la usa).
- No resincroniza ni reintenta: un error de trama es fatal para el canal.
- No pone plazos: el tiempo máximo lo da la señal.

## Uso

```ts
import { FrameFormat, FrameWriter, readFrames } from '@lib/framing';

const format = new FrameFormat([0xff, 0x44, 0x42, 0x4d], 16 * 1024 * 1024);
const writer = new FrameWriter(process.stderr, format);
await writer.write(new TextEncoder().encode('{}'), AbortSignal.timeout(1_000));

const result = await readFrames(process.stdin, format, {
  signal: new AbortController().signal,
  onFrame: () => ({ ok: true, value: undefined }),
});
```

## Garantías

- Memoria O(c + h + L_max): el trozo actual, la cabecera y a lo sumo una carga; nada crece con la cantidad de tramas.
- Tiempo O(b), b = bytes leídos: cada byte se copia una sola vez (prueba de escala con N y 10·N).
- Partir la misma secuencia en cualquier punto entrega las mismas cargas (prueba de propiedades).

## Pruebas

`tests/unit/lib/framing/`. Para correrlas:

```bash
npx vitest run --project unit tests/unit/lib/framing
```
