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

## Empaquetado

`npm run build:sidecars` empaqueta `core` con esbuild, junto con `engine` y con cada hilo, en una carpeta plana (ver [`scripts/README.md`](../../../scripts/README.md)). Para que el paquete funcione:

- Un hilo nuevo es un archivo `<nombre>.worker.ts`, con el nombre en minúsculas, dígitos y guiones. Se lanza con `new URL('./<nombre>.worker…', import.meta.url)`, como en `infrastructure/system/ParentWatchdog.ts`: así, empaquetado, apunta a su `<nombre>.worker.js` hermano.
- `better-sqlite3` no entra al paquete. Queda afuera y se carga de `node_modules`, al lado del Node del sidecar, cuando se usa.
- pino no puede usar transportes. Un transporte abre un hilo que en el paquete no existe, y falla con `DBM_PINO_TRANSPORT_NOT_BUNDLED`. El logger escribe a un destino propio y síncrono.

Las pruebas que arrancan `core` completo van en `*.native.test.ts`, con su propia carpeta de datos. Diagramas: [arquitectura](../../../documentation/arquitectura.md#arranque-y-cierre-de-core).
