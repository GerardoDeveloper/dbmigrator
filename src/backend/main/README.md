# `main/`: el sidecar `core`

**Para quién**: quien toca el arranque, el cierre o el IPC de `core`.
**Qué supone**: saber qué es un proceso hijo y `AbortSignal`.

`core` es el proceso que manda: arranca los datos propios, atiende los pedidos que reenvía el shell y lanza `engine`.

| Archivo | Qué hace |
|---|---|
| `index.ts` | Punto de entrada. Reserva `stdout` y engancha SIGTERM. |
| `composition-root.ts` | Arma las partes y ordena arranque, atención y cierre. |
| `lifecycle/` | Pasos del arranque y la pila para deshacerlos (`UndoStack`). |
| `core.ts` | Ciclo de pedidos y cierre de `engine`. |
| `channels.ts` | Canal con el shell y lanzamiento de `engine`. |
| `ipc/` | Router, borde seguro (`safeHandler`) y controladores. |
| `shell-protocol.ts` | Mensajes shell ⇄ `core`. |
| `core-args.ts` | Argumentos de arranque. Ninguno es secreto. |

Reglas:

- `stdout` es solo del protocolo. Nunca `console.log`.
- Un paso nuevo del arranque apila cómo deshacerse.
- Un canal IPC nuevo se declara en `shared/contracts/ipc.ts`.

Las pruebas que arrancan `core` completo van en `*.native.test.ts`, con su propia carpeta de datos. Diagramas: [arquitectura](../../../documentation/arquitectura.md#arranque-y-cierre-de-core).
