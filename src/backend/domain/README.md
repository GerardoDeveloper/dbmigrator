# `domain/`: conceptos y reglas puras

**Para quién**: quien agrega un estado, un entorno o un identificador del dominio.
**Qué supone**: saber qué es una función pura y qué es un tipo con marca nominal (*branded type*).

`domain` define qué es una migración: los estados del Run, los entornos de un perfil y los identificadores. Todo lo que hace es cálculo sobre valores. No toca el disco ni la red, así que se prueba sin dobles.

| Archivo | Qué hace |
|---|---|
| `run/RunStatus.ts` | Los 22 estados del Run (`RUN_STATUSES`), el tipo `RunStatus` y los terminales (`TERMINAL_STATUSES`). |
| `types/Environment.ts` | Los cuatro entornos de un perfil (`ENVIRONMENTS`) y `isEnvironment`, que compara sin convertir el texto. |
| `value-objects/Identifier.ts` | Identificadores marcados (`RunId`, `ChunkId`, `ProfileId`, `ConfirmationId`, `AuthorizationId`, `DraftId`) y `parseIdentifier`, que valida el UUID v7 canónico. |

Pendientes (hoy son carpetas vacías con `.gitkeep`):

- `plan/`: pendiente: 006 T003 (entidades del plan y hash canónico); 007 T026 y 009 T002 también la usan.
- `validation/`: pendiente: 008 T003 (`MerkleTree`).
- `chunk/`, `events/`, `errors/`, `schema/` y `services/`: ninguna tarea de los `tasks.md` las crea todavía.

Reglas:

- `domain` no importa nada externo: solo rutas relativas o `@domain/*` (regla de `eslint.config.js`). Tampoco importa `shared` ni `lib`, por Art. II. Si una regla necesita un dato de afuera, lo recibe por parámetro.
- Sin E/S, sin APIs de Node, sin reloj ni aleatoriedad. Los identificadores nacen en el puerto `IdGenerator` de `application`; acá solo se valida su formato.
- Un estado o un entorno nuevo se define solo en su archivo. El TraceStore y la UI importan esas constantes; si las repetís, los catálogos se desfasan.
- Un valor que llega de un borde se valida antes de usarlo (`parseIdentifier`, `isEnvironment`): los tipos no existen en tiempo de ejecución.

Pruebas: `tests/unit/domain/` (`types/`, `run/` y `value-objects/`). Las pruebas adversariales viven al lado de las normales, con el sufijo `.adversarial.test.ts`. Arquitectura general: [arquitectura](../../../documentation/arquitectura.md).
