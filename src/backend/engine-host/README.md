# `engine-host/`: el sidecar `engine`

**Para quién**: quien toca `engine` o su protocolo con `core`.
**Qué supone**: saber qué es un proceso hijo y un `worker_thread`.

`engine` ejecutará las migraciones en un proceso aparte, para que un cuelgue no arrastre a `core`. **Hoy no migra**: late cada 2 s, vigila a su padre y termina en orden.

| Archivo | Qué hace |
|---|---|
| `main.ts` | Punto de entrada. Reserva `stdout`. |
| `composition-root.ts` | Arma las partes y lanza el vigía del padre antes de atender. |
| `engine.ts` | Ciclo: latido, comandos y cierre. |
| `heartbeat.ts` | Latido con temporizador inyectado. |
| `protocol.ts` | Mensajes `core` ⇄ `engine` y el sobre que reusa shell ⇄ `core`. |
| `engine-args.ts` | Argumentos de arranque. |
| `worker-pool/` | Vacía. |

Reglas:

- `stdout` es solo del protocolo.
- Un mensaje nuevo se suma a la unión de su sentido en `protocol.ts`. Es un cambio de contrato (SDD).
- Los comandos de un Run se registran y se ignoran hasta la feature 007.
- Al terminar, `main.ts` destruye `stdin`. Si el ciclo se cortó sin que `core` cerrara la entrada (por ejemplo, porque el vigía se detuvo), la lectura pendiente mantendría vivo el proceso. Así `engine` sale igual, con `ENGINE_WATCHDOG_LOST`.

Salidas: 0 ordenado, 1 canal roto o vigía perdido, 2 argumentos inválidos. Más en [arquitectura](../../../documentation/arquitectura.md#protocolo-enmarcado).
