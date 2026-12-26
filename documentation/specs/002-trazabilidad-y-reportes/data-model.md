# Trazabilidad completa: modelo de datos normalizado (TraceStore)

> **Fuente**: *DBMigrator — Especificación de Ejecución para Claude Code v5.1.0*: §23 (líneas 2110–2320).
> **Texto sin modificar** (las referencias «Sección N» apuntan a la numeración del documento original; ver `README.md` → mapa de trazabilidad).

## 23. TRAZABILIDAD COMPLETA (MODELO DE DATOS NORMALIZADO)

### 23.1 Diseño
- Puerto `TraceStore` (application) con adaptadores:
  - **SQLite local** (por defecto), en un archivo separado de la base de la app: `userData/trace/trace.db` (WAL, `foreign_keys=ON`).
  - **BD externa centralizada** (opcional, para auditoría corporativa), usando el mismo sistema de plugins (PostgreSQL, SQL Server, etc.). El DDL se escribe en SQL estándar y cada plugin lo adapta con su `DdlDialect`.
- Modelo en **tercera forma normal (3FN)**: catálogos separados, sin datos repetidos, claves foráneas en todas las relaciones, tiempos en UTC (`TIMESTAMP` en ISO-8601) más reloj monotónico para duraciones.
- **Nunca se guardan datos de filas ni secretos** en las trazas. Las PK de filas rechazadas/divergentes se guardan cifradas cuando `sensitiveData = true`.
- Tablas de auditoría y seguridad **append-only** con cadena de hashes HMAC (detección de manipulación).
- Los reportes, el historial y la auditoría se construyen exclusivamente desde estas tablas (fuente única de verdad).
- **Escritor único**: solo el proceso main escribe en `trace.db` (12.2); así la cadena HMAC no tiene condiciones de carrera.
- Los catálogos (`run_status`, `phase_type`, etc.) se siembran desde las constantes de código (por ejemplo `RUN_STATUSES`, 6.3) en la migración inicial; un test verifica que coinciden.

### 23.2 Diagrama de entidades (resumen)
```
operator ─┐                  ┌─ connection_endpoint (origen)
host_env ─┼─< migration_run >┼─ connection_endpoint (destino)
plan ─< plan_version ─┘  │   └─ run_status (catálogo)
                         ├─< run_option
                         ├─< run_confirmation
                         ├─< run_state_transition
                         ├─< run_phase ─< ddl_statement
                         ├─< run_table ─< column_mapping
                         │      ├─< table_chunk ─< chunk_attempt
                         │      │       ├─< batch (opcional)
                         │      │       └─< row_reject
                         │      └─< validation_check ─< validation_result
                         ├─< error_record
                         ├─< event ─< event_attribute
                         ├─< resource_sample
                         ├─< load_probe_sample
                         ├─< throttle_decision
                         ├─< report
                         └─< security_event (también sin run)
```

### 23.3 DDL (SQLite; adaptar tipos por dialecto en el adaptador externo)

> Orden de creación: catálogos → contexto → plan → `error_record` → run → tablas/chunks → resto. SQLite tolera referencias adelantadas, pero los adaptadores externos (PG, SQL Server) requieren este orden o agregar las FK con `ALTER TABLE` al final.

```sql
-- ===== Catálogos =====
CREATE TABLE engine          (id INTEGER PRIMARY KEY, code TEXT UNIQUE NOT NULL, name TEXT NOT NULL);
CREATE TABLE run_status      (id INTEGER PRIMARY KEY, code TEXT UNIQUE NOT NULL, is_terminal INTEGER NOT NULL);
CREATE TABLE phase_type      (id INTEGER PRIMARY KEY, code TEXT UNIQUE NOT NULL, ordinal INTEGER NOT NULL);
CREATE TABLE strategy_type   (id INTEGER PRIMARY KEY, code TEXT UNIQUE NOT NULL);
CREATE TABLE severity        (id INTEGER PRIMARY KEY, code TEXT UNIQUE NOT NULL, level INTEGER NOT NULL);
CREATE TABLE event_type      (id INTEGER PRIMARY KEY, code TEXT UNIQUE NOT NULL, description TEXT);
CREATE TABLE error_category  (id INTEGER PRIMARY KEY, code TEXT UNIQUE NOT NULL, retryable INTEGER NOT NULL);
CREATE TABLE validation_type (id INTEGER PRIMARY KEY, code TEXT UNIQUE NOT NULL); -- L0..L7
CREATE TABLE security_action (id INTEGER PRIMARY KEY, code TEXT UNIQUE NOT NULL);
CREATE TABLE chunk_status    (id INTEGER PRIMARY KEY, code TEXT UNIQUE NOT NULL);

-- ===== Contexto =====
CREATE TABLE operator (
  id TEXT PRIMARY KEY, os_user TEXT NOT NULL, os_domain TEXT, hostname TEXT NOT NULL,
  UNIQUE (os_user, os_domain, hostname));
CREATE TABLE host_environment (
  id TEXT PRIMARY KEY, os_name TEXT NOT NULL, os_version TEXT NOT NULL, arch TEXT NOT NULL,
  cpu_model TEXT, cpu_count INTEGER, total_memory_bytes INTEGER,
  app_version TEXT NOT NULL, electron_version TEXT NOT NULL, node_version TEXT NOT NULL,
  captured_at TEXT NOT NULL);
CREATE TABLE connection_endpoint (            -- sin secretos
  id TEXT PRIMARY KEY, engine_id INTEGER NOT NULL REFERENCES engine(id),
  environment TEXT NOT NULL, host TEXT, port INTEGER, database_name TEXT NOT NULL,
  username TEXT, server_version TEXT, server_identity TEXT,
  tls_mode TEXT NOT NULL, tls_protocol TEXT, tls_cipher TEXT, server_cert_sha256 TEXT,
  via_ssh_tunnel INTEGER NOT NULL DEFAULT 0, ssh_host_fingerprint TEXT, is_replica INTEGER);

-- ===== Plan =====
CREATE TABLE plan (id TEXT PRIMARY KEY, name TEXT NOT NULL, created_at TEXT NOT NULL,
                   created_by INTEGER REFERENCES operator(id));
CREATE TABLE plan_version (                   -- inmutable
  id TEXT PRIMARY KEY, plan_id TEXT NOT NULL REFERENCES plan(id), version INTEGER NOT NULL,
  content_json TEXT NOT NULL, content_sha256 TEXT NOT NULL, created_at TEXT NOT NULL,
  UNIQUE (plan_id, version));

-- ===== Run =====
CREATE TABLE migration_run (
  id TEXT PRIMARY KEY, plan_version_id TEXT NOT NULL REFERENCES plan_version(id),
  parent_run_id TEXT REFERENCES migration_run(id),        -- cadena de reanudaciones
  operator_id TEXT NOT NULL REFERENCES operator(id),
  host_environment_id TEXT NOT NULL REFERENCES host_environment(id),
  source_endpoint_id TEXT NOT NULL REFERENCES connection_endpoint(id),
  target_endpoint_id TEXT NOT NULL REFERENCES connection_endpoint(id),
  status_id INTEGER NOT NULL REFERENCES run_status(id),
  consistency_mode TEXT NOT NULL, is_dry_run INTEGER NOT NULL,
  source_schema_fingerprint TEXT, snapshot_ref TEXT,       -- snapshot id / SCN
  started_at TEXT, ended_at TEXT, duration_ms INTEGER,
  rows_read INTEGER DEFAULT 0, rows_written INTEGER DEFAULT 0, rows_rejected INTEGER DEFAULT 0,
  bytes_read INTEGER DEFAULT 0, bytes_written INTEGER DEFAULT 0,
  final_outcome TEXT, summary_hmac TEXT);
CREATE TABLE run_option (run_id TEXT NOT NULL REFERENCES migration_run(id), key TEXT NOT NULL,
  value TEXT NOT NULL, is_default INTEGER NOT NULL, PRIMARY KEY (run_id, key));
CREATE TABLE run_confirmation (id TEXT PRIMARY KEY, run_id TEXT NOT NULL REFERENCES migration_run(id),
  confirmation_code TEXT NOT NULL, accepted INTEGER NOT NULL, typed_text_sha256 TEXT, confirmed_at TEXT NOT NULL);
CREATE TABLE run_state_transition (id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id TEXT NOT NULL REFERENCES migration_run(id),
  from_status_id INTEGER REFERENCES run_status(id), to_status_id INTEGER NOT NULL REFERENCES run_status(id),
  reason TEXT, triggered_by TEXT NOT NULL,                 -- user | system | governor | supervisor
  occurred_at TEXT NOT NULL);
CREATE TABLE run_phase (id TEXT PRIMARY KEY, run_id TEXT NOT NULL REFERENCES migration_run(id),
  phase_type_id INTEGER NOT NULL REFERENCES phase_type(id), status TEXT NOT NULL,
  started_at TEXT, ended_at TEXT, duration_ms INTEGER);
CREATE TABLE ddl_statement (id TEXT PRIMARY KEY, run_phase_id TEXT NOT NULL REFERENCES run_phase(id),
  run_table_id TEXT REFERENCES run_table(id), side TEXT NOT NULL CHECK (side IN ('source','target')),
  intent_at TEXT NOT NULL, executed_at TEXT, duration_ms INTEGER, sql_text TEXT NOT NULL,
  sql_sha256 TEXT NOT NULL, status TEXT NOT NULL, error_id TEXT REFERENCES error_record(id),
  is_reversible INTEGER NOT NULL, reverse_sql_text TEXT);

-- ===== Tablas, columnas, chunks =====
CREATE TABLE run_table (id TEXT PRIMARY KEY, run_id TEXT NOT NULL REFERENCES migration_run(id),
  source_schema TEXT, source_name TEXT NOT NULL, target_schema TEXT, target_name TEXT NOT NULL,
  strategy_id INTEGER NOT NULL REFERENCES strategy_type(id), chunking_method TEXT NOT NULL,
  load_order INTEGER NOT NULL, has_primary_key INTEGER NOT NULL, where_filter_sha256 TEXT,
  estimated_rows INTEGER, estimated_bytes INTEGER, status TEXT NOT NULL,
  started_at TEXT, ended_at TEXT, rows_read INTEGER DEFAULT 0, rows_written INTEGER DEFAULT 0,
  rows_rejected INTEGER DEFAULT 0, bytes_read INTEGER DEFAULT 0, bytes_written INTEGER DEFAULT 0,
  source_merkle_root TEXT, target_merkle_root TEXT, integrity_outcome TEXT,
  UNIQUE (run_id, source_schema, source_name));
CREATE TABLE column_mapping (id TEXT PRIMARY KEY, run_table_id TEXT NOT NULL REFERENCES run_table(id),
  ordinal INTEGER NOT NULL, source_column TEXT NOT NULL, source_native_type TEXT NOT NULL,
  canonical_type TEXT NOT NULL, target_column TEXT NOT NULL, target_native_type TEXT NOT NULL,
  fidelity TEXT NOT NULL CHECK (fidelity IN ('EXACT','LOSSY')), lossy_reason TEXT,
  transform_code TEXT NOT NULL, is_excluded INTEGER NOT NULL);
CREATE TABLE table_chunk (id TEXT PRIMARY KEY, run_table_id TEXT NOT NULL REFERENCES run_table(id),
  ordinal INTEGER NOT NULL, range_start TEXT, range_end TEXT,          -- JSON; NULL = abierto
  status_id INTEGER NOT NULL REFERENCES chunk_status(id), attempt_count INTEGER NOT NULL DEFAULT 0,
  rows_read INTEGER, rows_written INTEGER, bytes_read INTEGER, bytes_written INTEGER,
  source_digest TEXT, written_digest TEXT, target_digest TEXT,
  last_committed_key TEXT,                                              -- checkpoint intra-chunk
  lease_owner TEXT, lease_expires_at TEXT,                              -- v2 multinodo
  started_at TEXT, ended_at TEXT, UNIQUE (run_table_id, ordinal));
CREATE TABLE chunk_attempt (id TEXT PRIMARY KEY, chunk_id TEXT NOT NULL REFERENCES table_chunk(id),
  attempt_no INTEGER NOT NULL, worker_id TEXT, started_at TEXT NOT NULL, ended_at TEXT,
  outcome TEXT NOT NULL, error_id TEXT REFERENCES error_record(id), UNIQUE (chunk_id, attempt_no));
CREATE TABLE batch (id TEXT PRIMARY KEY, chunk_attempt_id TEXT NOT NULL REFERENCES chunk_attempt(id),
  ordinal INTEGER NOT NULL, rows INTEGER NOT NULL, bytes INTEGER NOT NULL,
  read_ms INTEGER, transform_ms INTEGER, write_ms INTEGER, commit_ms INTEGER, committed_at TEXT);
CREATE TABLE row_reject (id TEXT PRIMARY KEY, chunk_attempt_id TEXT NOT NULL REFERENCES chunk_attempt(id),
  pk_value_enc BLOB, column_name TEXT, error_id TEXT NOT NULL REFERENCES error_record(id),
  payload_file TEXT, payload_offset INTEGER);                           -- archivo cifrado

-- ===== Validación =====
CREATE TABLE validation_check (id TEXT PRIMARY KEY, run_table_id TEXT NOT NULL REFERENCES run_table(id),
  validation_type_id INTEGER NOT NULL REFERENCES validation_type(id),
  started_at TEXT, ended_at TEXT, outcome TEXT NOT NULL);
CREATE TABLE validation_result (id TEXT PRIMARY KEY, validation_check_id TEXT NOT NULL REFERENCES validation_check(id),
  chunk_id TEXT REFERENCES table_chunk(id), column_name TEXT, metric TEXT NOT NULL,
  source_value TEXT, target_value TEXT, is_match INTEGER NOT NULL, explanation TEXT);

-- ===== Errores, eventos, recursos =====
CREATE TABLE error_record (id TEXT PRIMARY KEY, run_id TEXT REFERENCES migration_run(id),
  occurred_at TEXT NOT NULL, category_id INTEGER NOT NULL REFERENCES error_category(id),
  code TEXT NOT NULL, native_code TEXT, sqlstate TEXT, component TEXT NOT NULL,
  message_redacted TEXT NOT NULL, stack_sha256 TEXT, was_retried INTEGER NOT NULL DEFAULT 0,
  resolution TEXT);                                                     -- retried_ok | skipped | aborted | paused
CREATE TABLE event (id INTEGER PRIMARY KEY AUTOINCREMENT, run_id TEXT REFERENCES migration_run(id),
  occurred_at TEXT NOT NULL, monotonic_ns INTEGER NOT NULL,
  severity_id INTEGER NOT NULL REFERENCES severity(id), event_type_id INTEGER NOT NULL REFERENCES event_type(id),
  component TEXT NOT NULL, correlation_id TEXT, message TEXT NOT NULL);
CREATE TABLE event_attribute (event_id INTEGER NOT NULL REFERENCES event(id), key TEXT NOT NULL,
  value TEXT NOT NULL, PRIMARY KEY (event_id, key));
CREATE TABLE resource_sample (id INTEGER PRIMARY KEY AUTOINCREMENT, run_id TEXT NOT NULL REFERENCES migration_run(id),
  sampled_at TEXT NOT NULL, rss_bytes INTEGER, heap_used_bytes INTEGER, cpu_percent REAL,
  rows_per_second REAL, bytes_per_second REAL, active_pipelines INTEGER, backpressure_wait_ms INTEGER);
CREATE TABLE load_probe_sample (id INTEGER PRIMARY KEY AUTOINCREMENT, run_id TEXT NOT NULL REFERENCES migration_run(id),
  endpoint_id TEXT NOT NULL REFERENCES connection_endpoint(id), sampled_at TEXT NOT NULL,
  metric TEXT NOT NULL, value REAL NOT NULL);
CREATE TABLE throttle_decision (id INTEGER PRIMARY KEY AUTOINCREMENT, run_id TEXT NOT NULL REFERENCES migration_run(id),
  decided_at TEXT NOT NULL, action TEXT NOT NULL, reason TEXT NOT NULL,
  rate_before REAL, rate_after REAL, trigger_sample_id INTEGER REFERENCES load_probe_sample(id));

-- ===== Seguridad y reportes =====
CREATE TABLE security_event (id INTEGER PRIMARY KEY AUTOINCREMENT, occurred_at TEXT NOT NULL,
  operator_id TEXT NOT NULL REFERENCES operator(id), run_id TEXT REFERENCES migration_run(id),
  action_id INTEGER NOT NULL REFERENCES security_action(id), target TEXT, outcome TEXT NOT NULL,
  details_json TEXT, prev_hmac TEXT, hmac TEXT NOT NULL);               -- append-only, encadenado
CREATE TABLE report (id TEXT PRIMARY KEY, run_id TEXT NOT NULL REFERENCES migration_run(id),
  generated_at TEXT NOT NULL, format TEXT NOT NULL, file_path TEXT, content_sha256 TEXT NOT NULL, hmac TEXT NOT NULL);

-- ===== Índices =====
CREATE INDEX ix_run_status ON migration_run(status_id, started_at);
CREATE INDEX ix_chunk_table_status ON table_chunk(run_table_id, status_id);
CREATE INDEX ix_event_run_time ON event(run_id, occurred_at);
CREATE INDEX ix_error_run ON error_record(run_id, category_id);
CREATE INDEX ix_security_time ON security_event(occurred_at);
CREATE INDEX ix_resource_run ON resource_sample(run_id, sampled_at);

-- ===== Protección append-only (SQLite) =====
CREATE TRIGGER trg_security_no_update BEFORE UPDATE ON security_event BEGIN SELECT RAISE(ABORT, 'append-only'); END;
CREATE TRIGGER trg_security_no_delete BEFORE DELETE ON security_event BEGIN SELECT RAISE(ABORT, 'append-only'); END;
CREATE TRIGGER trg_transition_no_update BEFORE UPDATE ON run_state_transition BEGIN SELECT RAISE(ABORT, 'append-only'); END;
```

### 23.4 Niveles de detalle (configurable en Configuración → Trazabilidad)
| Nivel | Qué se registra | Uso |
|---|---|---|
| `standard` (por defecto) | Todo salvo `batch`; `resource_sample` cada 5 s | Producción, TB/PB |
| `detailed` | + `batch` y muestras cada 1 s | Diagnóstico de rendimiento |
| `forensic` | + eventos de depuración y atributos extendidos | Investigación de incidentes |

Siempre se registran (independientemente del nivel): transiciones, intenciones DDL, chunks, intentos, errores, validaciones, decisiones del governor, confirmaciones y eventos de seguridad.

### 23.5 Escritura, retención y consultas
- `TraceWriter` con cola acotada: lotes cada 250 ms o 500 eventos; eventos críticos síncronos (Sección 15.4).
- Retención configurable para tablas de alto volumen no protegidas (`event`, `event_attribute`, `resource_sample`, `load_probe_sample`, `batch`; por defecto 90 días), con purga registrada en `security_event`.
- `security_event` y `run_state_transition` **nunca** se borran desde la app (los triggers lo impiden). Para controlar su tamaño: "Rotar archivo de trazas" exporta y firma el archivo actual, lo archiva como `trace-<fecha>.db` (solo lectura) y crea un `trace.db` nuevo cuyo primer `security_event` referencia el último HMAC del archivo anterior (continuidad de la cadena). El borrado de archivos archivados es una acción manual del usuario fuera de la app.
- Exportación de trazas de un Run (JSON/CSV) para sistemas externos (SIEM).
- Vistas de lectura (read model) para reportes: `v_run_summary`, `v_table_summary`, `v_integrity_summary`, `v_error_summary`, `v_timeline`.
- Consultas de auditoría de ejemplo documentadas: "¿quién migró qué tabla a producción y cuándo?", "¿qué Runs tuvieron mismatch?", "¿qué confirmaciones aceptó el operador?", "¿se degradó TLS alguna vez?".
