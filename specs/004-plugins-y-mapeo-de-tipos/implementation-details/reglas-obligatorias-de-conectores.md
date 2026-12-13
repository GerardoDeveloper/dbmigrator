# Reglas de conectores, escritura masiva y límites de parámetros

> **Fuente**: *DBMigrator — Especificación de Ejecución para Claude Code v5.1.0*: §7.2 (líneas 737–752); §7.3 (líneas 754–767); §7.4 (líneas 769–774).
> **Texto sin modificar** (las referencias «Sección N» apuntan a la numeración del documento original; ver `README.md` → mapa de trazabilidad).

### 7.2 Reglas obligatorias para todos los conectores
- **Siempre consultas parametrizadas** para valores. Identificadores solo vía `quoteIdent` (escapa comillas del dialecto) y validados contra el esquema introspectado (whitelist).
- **Lectura por keyset pagination** (`WHERE pk > :last ORDER BY pk LIMIT n`), no `OFFSET` (O(n²)). Si la tabla no tiene PK: usar rangos físicos si el motor los soporta (`ctid`, `ROWID`); si no, cursor/stream y marcar la tabla como "no reanudable a mitad" en la UI.
- **PK compuestas**: cada plugin genera la comparación expandida `a > ? OR (a = ? AND b > ?)` (SQL Server no soporta comparación de tuplas); los motores que sí la soportan pueden usar `(a, b) > (?, ?)` si el plan de ejecución usa el índice.
- **Orden de claves**: el orden de recorrido se define en el **origen**. Para PK de texto se usa una comparación binaria determinista (`COLLATE "C"` en PG, `COLLATE Latin1_General_BIN2` en SQL Server, `BINARY` en MySQL, `NLSSORT(... 'NLS_SORT=BINARY')` en Oracle) solo si el índice lo permite sin full scan; si no, se usa la colación del índice y la validación L2 emplea el digest multiset (9.6). Los `uniqueidentifier` de SQL Server se ordenan distinto que en otros motores: misma regla.
- La consistencia de lectura depende del modo elegido (Sección 22.4); la implementación concreta vive en cada plugin (Sección 7.5). Referencia para el modo `global_snapshot`:
  - PostgreSQL: `BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY` (+ `pg_export_snapshot()` para lectores paralelos).
  - MySQL/MariaDB: `START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY`.
  - SQL Server: `SNAPSHOT` si está habilitado; si no, advertir y usar `READ COMMITTED`.
  - Oracle: `SET TRANSACTION READ ONLY`.
- Configurar timeouts: conexión (15 s), consulta (configurable, por defecto 0 = sin límite para lecturas en stream, 300 s para DDL).
- Configurar `application_name` / `program_name` = `DBMigrator/<version>` para trazabilidad en el servidor.
- Normalizar encoding a UTF-8 (`client_encoding=UTF8`, `charset=utf8mb4`, etc.).
- Normalizar zona horaria de sesión a UTC.
- Tipos grandes (BIGINT, DECIMAL): leer como **string** o `BigInt`, nunca como `number` (pérdida de precisión). Ej.: `pg.types.setTypeParser` para 20/1700, `mysql2` con `supportBigNumbers: true, bigNumberStrings: true`, `decimalNumbers: false`.
- BLOB/CLOB grandes: leer como Buffer/stream; límite configurable de tamaño por celda con advertencia.

### 7.3 Escritura masiva por motor
| Motor | Método preferido | Fallback |
|---|---|---|
| PostgreSQL | `COPY ... FROM STDIN (FORMAT binary o csv)` vía `pg-copy-streams` | INSERT multi-fila parametrizado |
| MySQL/MariaDB | INSERT multi-fila (hasta `max_allowed_packet`) | INSERT por fila |
| SQL Server | `request.bulk(table)` de `mssql` | INSERT multi-fila (máx. 2100 parámetros por request) |
| Oracle | `connection.executeMany` con `bindDefs` | INSERT ALL |
| SQLite | Transacción + statement preparado reutilizado | — |

Upsert:
- PostgreSQL: `INSERT ... ON CONFLICT (pk) DO UPDATE`.
- MySQL: `INSERT ... ON DUPLICATE KEY UPDATE`.
- SQL Server / Oracle: `MERGE` (cargar primero a tabla staging temporal).
- SQLite: `INSERT ... ON CONFLICT DO UPDATE`.

### 7.4 Límites de parámetros por statement (respetarlos en `batcher.ts`)
- SQL Server: 2100 parámetros.
- PostgreSQL: 65535 parámetros.
- SQLite: 32766 (versiones modernas); usar 999 si la versión es < 3.32.
- MySQL/MariaDB: 65.535 placeholders por *prepared statement* y, además, el tamaño total limitado por `max_allowed_packet` (leer la variable al conectar).
- Oracle: usar `executeMany` (sin límite práctico de este tipo).
