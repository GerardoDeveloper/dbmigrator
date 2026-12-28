# Contrato del protocolo de drivers (propuesta v1)

> **Estado**: vigente; las aclaraciones NC-011.3 (puerto `DriverTransport`) y NC-011.4 (Protobuf) están resueltas. El formato definitivo de bytes se confirma con el spike T006. Fija **propiedades obligatorias**, no el formato definitivo de bytes. El contrato fuente es `DialectPlugin` de §7.1; este protocolo es su proyección sobre un proceso externo.

## Corte control plane / data plane

| Se queda en TypeScript (`src/backend/plugins/<motor>`) | Pasa al sidecar (opcional por motor) |
|---|---|
| `manifest`, `capabilities`, generación de DDL, mapeo de tipos, decisiones de estrategia | `ConnectionFactory`, `RowReader`, `BulkWriter`, `ChunkBoundaryProvider`, `LoadProbe`, `ServerSideHasher` y la introspección que lee del catálogo |

Razón: la lógica que cambia con el motor y es difícil de probar con el servidor (DDL, tipos) queda en un solo lenguaje y bajo la suite de contrato existente; solo la E/S pesada cambia de lenguaje.

## Transporte

- Proceso hijo lanzado por `engine-host`; mensajes con prefijo de longitud sobre `stdin/stdout`; `stderr` solo para logs estructurados **sin secretos**. El driver termina en ≤ 2 s cuando se cierra su `stdin` y `engine` verifica su *hash* contra el manifiesto antes de lanzarlo (feature 012, FR-005, FR-008, FR-014).
- Las credenciales viajan **solo** dentro del mensaje `Connect`, nunca en `argv`, variables de entorno ni archivos (Art. V). Limitación a documentar: en Go y Rust no se puede garantizar el borrado de memoria de un secreto (recolector de basura, copias del *runtime*); se minimiza su vida y se declara como limitación, no como garantía.
- Supervisión: reutiliza el supervisor/watchdog de §15.4 (muerte del sidecar = fallo clasificado como los demás, sin reintento automático si es ambiguo).

## Mensajes mínimos

`Hello{protocol_version, driver_id, driver_version, engine_versions_tested}` → `Capabilities` · `Connect{tls, auth, secrets}` (`tls` puede traer la huella SHA-256 del certificado fijado, NC-005.2; el sidecar exige ese certificado exacto y nunca usa `trustServerCertificate`) · `Introspect*` · `OpenReader{chunk}` · `ReadBatch{credit}` (control de flujo por créditos: el sidecar no envía más lotes que créditos recibidos) · `WriteBatch{rows, batch, ledger_write}` → `CommitState` · `Hash` · `CopyChunk{chunk, target, conversion_plan, digest_spec, batch, ledger_write}` → `ChunkProgress` → `CommitState` → `ChunkResult{rows_read, rows_written, source_digest, lossy[]}` (bombeo directo) · `Probe{steps}` → `ProbeStep{dns|tcp|tls|auth, ok, detalle}` · `Cancel{id}` · `Close` · `Error{code, class, retryable, commit_uncertain}`.

## Bombeo directo (`CopyChunk`)

- Solo se usa cuando origen y destino los atiende la **misma instancia** de sidecar, los dos declaran la capability, todo el plan de conversión está en el conjunto cerrado y el *digest* L1 se calcula en el sidecar (NC-007.24). `engine` lo decide por tabla en el preflight; no cambia de ruta a mitad de una tabla ni como reintento. Si no, se usa `OpenReader`/`ReadBatch` y `WriteBatch` (las filas cruzan una vez).
- `conversion_plan` es **declarativo** y lo genera TS: por columna, una operación de un **conjunto cerrado** (copia, cambio de tipo entero/texto, reescalado decimal con política, truncado o redondeo de precisión temporal con política, transcodificación de texto, normalización de nulos). Una operación fuera del conjunto hace que el chunk use la ruta normal; el sidecar nunca improvisa.
- El sidecar calcula el *digest* L1 del lado de lectura con la **misma** codificación canónica de la feature 008 (versión declarada en `digest_spec`), como HMAC con la clave del Run que viaja en `digest_spec` (secreta, igual que las credenciales; NC-008.1); vectores dorados comunes a TS, Go y Java.
- El sidecar no escribe checkpoints ni trazas: `engine` los registra al recibir `ChunkResult`. Un corte durante la escritura es `commit_uncertain`, igual que en la ruta normal.

## Lote, ledger y estado del `COMMIT` (NC-011.7)

- **Bloque `batch`**: `batch{run_id, batch_id, idempotency_key, key_range, row_count, digest}`. Va en cada `WriteBatch` y en cada `CopyChunk`. Identifica el lote para el ledger y para la reconciliación; el sidecar no interpreta su contenido, solo lo copia en los parámetros de `ledger_write`.
- **`ledger_write`**: sentencia **parametrizada** (texto con marcadores y valores por separado) que arma `engine` con el dialecto del destino: tabla `_dbm_batch_ledger`, columnas (`idempotency_key`, `run_id`, `table_plan_id`, `chunk_id`, `batch_ordinal`, `row_count`, `source_range_digest`, `committed_at`) y valores. Los identificadores ya vienen citados por `quoteIdent`. El sidecar la ejecuta **dentro de la misma transacción** que las filas del lote, justo antes del `COMMIT`. Si el motor o la tabla no admiten ledger (`supportsLedger: false`, NC-004.11), el campo viene vacío y el sidecar no escribe nada extra.
- **`CommitState{batch_id, state}`**: `state` es `not_sent | sent_unacked | committed | rolled_back`. El sidecar lo emite (a) al **enviar** el `COMMIT` (`sent_unacked`) y (b) al **recibir** la respuesta (`committed`) o al revertir (`rolled_back`). `not_sent` es el estado inicial del lote. Un corte de red con el lote en `sent_unacked` es `commit_uncertain` (propiedad 4): `engine` lo usa para la parada de emergencia (009 NC-009.7) y la reconciliación (007 NC-007.12).
- **Sin lógica de negocio** (propiedad 6): el sidecar no decide si hay ledger, no elige qué hacer con un lote incierto y no reintenta; ejecuta lo pedido y reporta el estado.

## Túnel SSH y sondeo

- Si el perfil usa túnel SSH y la conexión la abre el sidecar, el túnel también lo abre el sidecar (`x/crypto/ssh`). `Connect` lleva la *host key* esperada (SHA-256) que `core` guardó por TOFU; si no coincide, error sin conectar. No se abren puertos locales.
- `Probe` ejecuta los pasos del probador de conexión de la feature 003 con la misma pila TLS que usará la migración.

## Propiedades obligatorias (las verifica la suite de conformidad)

1. **Fidelidad de valores**: cada celda es una unión etiquetada (`null`, `int64` como texto decimal, `decimal` como texto con escala, `bytes`, `text` + codificación, `timestamp` sin zona con precisión explícita, `timestamptz` con offset). Prohibido `float` salvo columnas `float`/`double` del origen.
2. **Memoria acotada**: tamaño de lote y créditos configurables; memoria del sidecar independiente del tamaño de la tabla.
3. **Cancelación**: `Cancel` libera cursores/transacciones del servidor en ≤ N s (N configurable, probado).
4. **Errores clasificados**: cada error lleva `code` estable; un corte de red durante una escritura es `commit_uncertain`, nunca `retryable: true`.
5. **Versionado**: `protocol_version` mayor distinto = el host rechaza al sidecar. Cambios compatibles solo agregan campos; un verificador de rupturas del esquema corre en CI.
6. **Sin lógica de negocio**: el sidecar no decide estrategia, no reintenta, no escribe en `trace.db`; solo ejecuta lo pedido y reporta.

## Suite de conformidad

Una sola suite escrita en TypeScript que habla el protocolo contra **cualquier** sidecar (caja negra) y contra el driver TS. Mismos casos para todos los lenguajes: vectores dorados de tipos por motor, tabla grande con tope de memoria, cancelación a mitad de lote, corte de red, cadena de conexión con TLS legacy (feature 005), «ledger y lote en la misma transacción» (se corta entre las filas y el ledger: no queda ninguno de los dos) y «`CommitState`» (secuencia `not_sent` → `sent_unacked` → `committed` o `rolled_back`, también con la respuesta perdida), NC-011.7. Un driver nuevo se considera listo solo si pasa la misma suite que los demás.
