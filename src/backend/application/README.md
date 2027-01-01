# `application/`: puertos y políticas de los casos de uso

**Para quién**: quien escribe un caso de uso, un puerto o una regla de autorización.
**Qué supone**: saber qué es un puerto (interfaz que define la app y que otra capa implementa) y el tipo `Result<T, E>` de `shared`.

`application` define qué necesita la app y cómo se decide si una operación se permite. No conoce SQLite, los drivers, Tauri ni Node. Cada necesidad externa entra por un puerto, y la implementa `infrastructure` o `plugins`.

| Carpeta | Qué hay hoy |
|---|---|
| `ports/` | Contratos: `Clock`, `IdGenerator`, `Logger`, `SecretVault`, `SettingsRepository` y `DraftRepository` (Repository que lee por páginas), `StorageError`, `OperationAuthorizer`, `AuthorizationAuditLog` y la marca `DatabaseMutationPort`. |
| `policies/` | `RuleListAuthorizer`, que evalúa una lista de `AuthorizationRule` y registra cada decisión; `evaluateRule`, `copyRequest` y `OwnFields` (lectura de propiedades propias). |

Pendientes (hoy son carpetas vacías con `.gitkeep`):

- `use-cases/reporting/`: pendiente: 002 T021 (`BuildReport`).
- `use-cases/profiles/`: pendiente: 003 T008 (`SaveProfile`, `TestConnection`).
- `use-cases/planning/`: pendiente: 006 T006 y T020.
- `use-cases/execution/`: pendiente: 007 T039 y 009 T024.
- `use-cases/validation/`, `dto/` y `ports/dialect/`: ninguna tarea de los `tasks.md` las crea todavía.
- `preflight/`: pendiente: 005 T014, 007 T005c y 009 T005.
- `pipeline/`: pendiente: 008 T008 (codificador canónico en el pipeline).

Puede importar `domain`, `shared` y `lib` (por ejemplo `@lib/abort`). No puede importar `infrastructure`, `plugins`, `engine-host`, `main` ni el renderer (§4.2).

Reglas:

- Sin APIs de Node, drivers, SQLite ni `@tauri-apps`. Si algo falta, se agrega un puerto, no un import.
- Un efecto que escribe, borra, trunca, renombra o altera una base necesita un `Permit` de `OperationAuthorizer`. El puerto lo pide como último parámetro, así que sin permiso no compila.
- Un puerto que lee datos propios devuelve páginas o iteradores, nunca la tabla entera. Así la memoria no crece con la cantidad de registros.
- Un error esperado vuelve como `Result`. `StorageError` no lleva el mensaje del almacén, porque puede repetir SQL o datos.
- `Logger` acepta solo campos de una lista cerrada. No hay un objeto libre de contexto, para que ningún llamador vuelque un secreto.
- La implementación de un puerto vive en `infrastructure` o en un doble de `tests/support/`, nunca acá.

Pruebas: `tests/unit/application/policies/` y `tests/unit/application/ports/`. Los dobles (reloj, generador de IDs, logger y registro de auditoría) están en `tests/support/`. Arquitectura general: [arquitectura](../../../documentation/arquitectura.md).
