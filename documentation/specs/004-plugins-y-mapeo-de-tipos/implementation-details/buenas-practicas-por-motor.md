# Buenas prácticas específicas por motor

> **Fuente**: *DBMigrator — Especificación de Ejecución para Claude Code v5.1.0*: §7.5 (líneas 776–826).
> **Texto sin modificar** (las referencias «Sección N» apuntan a la numeración del documento original; ver `README.md` → mapa de trazabilidad).

### 7.5 Buenas prácticas específicas por motor (implementar en cada plugin)

> Estas prácticas viven solo en su plugin. Si una práctica requiere privilegios elevados o cambia el comportamiento del servidor, es **opcional, desactivada por defecto** y se muestra en Revisión.

#### PostgreSQL
- Lectura: `COPY (SELECT ... WHERE pk > $1 AND pk <= $2 ORDER BY pk) TO STDOUT (FORMAT binary)` por chunk; `pg-query-stream` como alternativa con `rowMode: 'array'`.
- Consistencia: `REPEATABLE READ READ ONLY` + `pg_export_snapshot()` y `SET TRANSACTION SNAPSHOT` en cada worker para un punto en el tiempo común. **Advertencia de producción**: un snapshot largo retiene el `xmin` y produce *bloat* (VACUUM no puede limpiar). Monitorear `age(backend_xmin)` y ofrecer modo `per_chunk` en producción.
- Sesión origen: `SET statement_timeout`, `SET lock_timeout = '2s'`, `SET idle_in_transaction_session_timeout`, `application_name`.
- Escritura: `COPY ... FROM STDIN (FORMAT binary)` vía `pg-copy-streams`; crear índices y FK después de la carga; `ANALYZE` al final.
- Opcionales (desactivados por defecto, con advertencia): `synchronous_commit = off` por sesión en destino (la verificación post-carga detecta cualquier pérdida), subir `maintenance_work_mem` por sesión para crear índices, tablas `UNLOGGED` + `SET LOGGED` al final (reescribe la tabla y genera WAL).
- Chunking: por PK; para tablas sin PK, rangos físicos por `ctid` (páginas) usando `relpages`.
- Fast path PG→PG: COPY binario de origen directo a COPY binario de destino sin decodificar, cuando no hay transformaciones y los tipos son idénticos (calculando el hash sobre los bytes canónicos igualmente).
- Métricas de carga: `pg_stat_activity` (activas, `wait_event`), `pg_locks` bloqueados, `pg_stat_replication` / `pg_last_xact_replay_timestamp()` para lag.

#### MySQL / MariaDB
- Lectura: `query().stream()` de `mysql2` con `rowsAsArray: true`, por chunk de PK; `START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY`.
- **Advertencia de producción**: transacciones largas hacen crecer el *history list length* de InnoDB (undo). Preferir `per_chunk` en primarias con carga.
- Sesión: `SET time_zone = '+00:00'`, `SET NAMES utf8mb4`, `sql_mode` estricto, `innodb_lock_wait_timeout` bajo, `MAX_EXECUTION_TIME` para SELECT.
- Escritura: INSERT multi-fila dimensionado por bytes según `max_allowed_packet`; por sesión `SET unique_checks=0, foreign_key_checks=0` durante la carga (y validación posterior obligatoria).
- `LOAD DATA LOCAL INFILE` solo mediante `infileStreamFactory` de `mysql2` alimentado por la app (nunca rutas arbitrarias); desactivado si el servidor no lo permite.
- `sql_log_bin = 0` **nunca** por defecto (rompe réplicas); solo opción avanzada con privilegio y confirmación.
- Índices secundarios con `ALGORITHM=INPLACE, LOCK=NONE` cuando sea posible.
- Métricas: `Threads_running`, `Innodb_row_lock_current_waits`, `Seconds_Behind_Source` / `Seconds_Behind_Master`.

#### SQL Server
> Compatibilidad con 2008–2016 (features por versión, TLS, code pages, tipos heredados, database snapshot): **Sección 29**, obligatoria para este plugin.
- Lectura: aislamiento `SNAPSHOT` (si `ALLOW_SNAPSHOT_ISOLATION` está activo) o `READ COMMITTED SNAPSHOT`. **Prohibido `NOLOCK`** (lecturas sucias, filas duplicadas o faltantes).
- Sesión origen: `SET LOCK_TIMEOUT 2000`, `SET DEADLOCK_PRIORITY LOW` (la migración es la víctima, no la app productiva), `APP_NAME` en la cadena de conexión, `arrayRowMode`.
- Escritura: bulk TDS (`request.bulk`) con `TABLOCK` en destino vacío; respetar 2100 parámetros por request en el fallback; `SET IDENTITY_INSERT ON` por tabla.
- Deshabilitar índices no clustered y reconstruirlos al final; al rehabilitar constraints usar `WITH CHECK CHECK CONSTRAINT` para que queden *trusted*.
- Informar el *recovery model* del destino (SIMPLE/BULK_LOGGED permiten carga con logging mínimo; FULL hace crecer el log: avisar y sugerir backups de log).
- Métricas: `sys.dm_exec_requests` (bloqueos, waits), `sys.dm_os_wait_stats`, lag de Always On (`sys.dm_hadr_database_replica_states`).

#### Oracle
- Lectura: modo Thin de `oracledb`, `fetchArraySize`/`prefetchRows` altos, `outFormat: OUT_FORMAT_ARRAY`, LOBs como stream.
- Consistencia recomendada: **flashback query `AS OF SCN :scn`** en cada chunk (punto en el tiempo común sin transacción larga). Riesgo `ORA-01555 snapshot too old`: verificar `UNDO_RETENTION` en preflight y advertir.
- Chunking por ROWID (`DBMS_PARALLEL_EXECUTE.CREATE_CHUNKS_BY_ROWID` si hay privilegios; si no, por PK).
- Escritura: `executeMany` con `batchErrors: true` y `bindDefs` explícitos; opcional hint `APPEND_VALUES` (direct-path, bloquea la tabla).
- `NOLOGGING` solo opcional, con advertencia (afecta recuperabilidad y Data Guard).
- Atención: `''` se almacena como NULL (conversión LOSSY declarada).
- Métricas: `v$session` activas, `v$lock`, `v$sysmetric`, lag de Data Guard (`v$dataguard_stats`).

#### SQLite
- Lectura: `better-sqlite3` `.iterate()` (no `.all()`), modo `raw(true)`.
- Escritura: transacción por lote, statement preparado reutilizado, `PRAGMA journal_mode=WAL`; `PRAGMA synchronous=OFF` solo si el archivo destino es nuevo, y `NORMAL` al finalizar.
- Una sola conexión escritora.

#### MongoDB (fase posterior)
- Lectura por rangos de `_id`, `readPreference: secondaryPreferred` en producción, `readConcern: 'majority'`; las transacciones con snapshot tienen límite de tiempo (60 s por defecto), así que la consistencia se maneja por chunk.
- Escritura: `bulkWrite` con `ordered: false` y `writeConcern: { w: 'majority' }`.
- Inferencia de esquema por muestreo configurable para destinos relacionales.
