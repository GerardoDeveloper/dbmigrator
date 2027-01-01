# `infrastructure/`

**Para quién**: quien conecta la app con el disco, los procesos o una librería.
**Qué supone**: conocer la idea de puerto y Adapter.

Acá están los Adapter: implementan los puertos de `application/ports/` con tecnología concreta. Por qué: así el resto del código no depende de SQLite, de pino ni de Node.

| Carpeta | Qué hay |
|---|---|
| `app-db/` | App DB en SQLite: apertura, migraciones, copia previa, bloqueo de instancia y Repository de borradores y configuración. |
| `logging/` | Loggers (archivos con rotación y `stderr`). |
| `secrets/` | `LockedSecretVault`: vault siempre bloqueado hasta 003 T012. |
| `system/` | Reloj, identificadores, canal enmarcado, procesos hijos, guarda de `stdout` y vigía del padre. |
| `canonical-encoding/`, `crypto/`, `files/`, `trace-store/` | Vacías. |

Reglas:

- No importa `plugins/`, y `plugins/` no la importa.
- Los datos propios se usan por un puerto Repository.
- Antes de guardar, un Repository comprueba que el valor vuelva igual (L-024).
- Lo genérico, que no conoce la app, va en `lib/`.

Las pruebas que cargan `better-sqlite3` van en `*.native.test.ts`. Más en [arquitectura](../../../documentation/arquitectura.md#capas-de-srcbackend).
