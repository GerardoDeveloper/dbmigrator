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

`Hello{protocol_version, driver_id, driver_version, engine_versions_tested}` → `Capabilities` · `Connect{tls, auth, secrets}` (`tls` puede traer la huella SHA-256 del certificado fijado, NC-005.2; el sidecar exige ese certificado exacto y nunca usa `trustServerCertificate`) · `Introspect*` · `OpenReader{chunk}` · `ReadBatch{credit}` (control de flujo por créditos: el sidecar no envía más lotes que créditos recibidos) · `WriteBatch{rows, batch, ledger_write, pre_write?}` → `CommitState` · `Hash` · `CopyChunk{chunk, target, conversion_plan, digest_spec, batch, ledger_write, pre_write?}` (`batch` sin `row_count` ni `digest`) → `ChunkProgress` → `CommitState` (`committed` lleva `row_count` y `digest`) → `ChunkResult{rows_read, rows_written, source_digest, lossy[]}` (bombeo directo) · `LedgerProbe{idempotency_key, probe_statement, timeout_ms}` → `LedgerProbeResult{state}` (`state` ∈ `exists | absent | unknown`) · `Probe{steps}` → `ProbeStep{dns|tcp|tls|auth, ok, detalle}` · `Cancel{id}` · `Close` · `Error{code, class, retryable, commit_uncertain}`.

## Bombeo directo (`CopyChunk`)

- Solo se usa cuando origen y destino los atiende la **misma instancia** de sidecar, los dos declaran la capability, todo el plan de conversión está en el conjunto cerrado, el *digest* L1 se calcula en el sidecar (NC-007.24) y el destino tiene ledger disponible (`supportsLedger`, NC-011.7). No se usa con `append` ni `upsert` sobre una tabla preexistente, ni con `delta_apply`, porque la validación por lote necesita las claves en `engine` (008 NC-008.11) (ajustado 2026-12-29, segundo Analyze, ER-09). `engine` lo decide por tabla en el preflight; no cambia de ruta a mitad de una tabla ni como reintento. Si no, se usa `OpenReader`/`ReadBatch` y `WriteBatch` (las filas cruzan una vez).
- `conversion_plan` es **declarativo** y lo genera TS: por columna, una operación de un **conjunto cerrado** (copia, cambio de tipo entero/texto, reescalado decimal con política, truncado o redondeo de precisión temporal con política, transcodificación de texto, normalización de nulos). Una operación fuera del conjunto hace que el chunk use la ruta normal; el sidecar nunca improvisa.
- El sidecar calcula el *digest* L1 del lado de lectura con la **misma** codificación canónica de la feature 008 (versión declarada en `digest_spec`), como HMAC con la clave del Run que viaja en `digest_spec` (secreta, igual que las credenciales; NC-008.1); vectores dorados comunes a TS, Go y Java.
- El sidecar no escribe checkpoints ni trazas: `engine` los registra al recibir `ChunkResult`. Un corte durante la escritura es `commit_uncertain`, igual que en la ruta normal.
- Cada `CopyChunk` es **un solo lote y una sola transacción**.
- `engine` registra la intención del lote antes de enviar `CopyChunk`, con `row_count` y `digest` nulos. Los completa con `CommitState{committed}` (así persiste `committed` con el digest) o `ChunkResult` o, después de un corte, con la fila del ledger. Si la fila no existe, eso solo prueba «no confirmado» con la sonda de 007 NC-007.12 (ajustado 2026-12-29, revisión independiente, RI-6).
- Si la relectura del *chunk* da cero filas, se envía igual un lote vacío (`CopyChunk` o `WriteBatch` sin filas) con `pre_write` y `ledger_write` (`row_count` = 0); el sidecar ejecuta las dos sentencias y confirma (007 NC-007.23) (ajustado 2026-12-29, revisión independiente, RI-9).

## Lote, ledger y estado del `COMMIT` (NC-011.7)

- **Bloque `batch`**: en `WriteBatch`, `batch{run_id, batch_id, idempotency_key, key_range, row_count, digest}`. En `CopyChunk`, `batch{run_id, batch_id, idempotency_key, key_range}`: `engine` no conoce `row_count` ni `digest` antes de la lectura, y la `idempotency_key` se deriva sin el digest (Run, tabla, *chunk*, ordinal, `generation` y rango). Identifica el lote para el ledger y para la reconciliación; el sidecar no interpreta su contenido.
- **`ledger_write`**: sentencia **parametrizada** (texto con marcadores y valores por separado) que arma `engine` con el dialecto del destino: tabla `_dbm_batch_ledger`, columnas (`idempotency_key`, `run_id`, `table_plan_id`, `chunk_id`, `batch_ordinal`, `row_count`, `source_range_digest`, `committed_at`) y valores. Los identificadores ya vienen citados por `quoteIdent`. El sidecar la ejecuta **dentro de la misma transacción** que las filas del lote, justo antes del `COMMIT`. En `WriteBatch` todos los valores llegan resueltos. En `CopyChunk`, `row_count` y `source_range_digest` llegan como **parámetros con nombre** y sin valor: el sidecar los completa con lo que leyó, antes del `COMMIT`; el resto llega resuelto. Si el motor o la tabla no admiten ledger (`supportsLedger: false`, NC-004.11), en `WriteBatch` el campo viene vacío y el sidecar no escribe nada extra; `CopyChunk` no se usa.
- **`pre_write`**: sentencia **parametrizada opcional** que arma `engine`, en `WriteBatch` y en `CopyChunk`. El sidecar la ejecuta en la **misma transacción** que las filas, **antes** de ellas. Se usa para dos cosas: el borrado del rango en el primer lote de una re-migración **con ledger** (007 NC-007.23) y el borrado previo de las filas en conflicto de un lote de `delta_apply` (solo 017 FR-011 (b); va con o sin ledger; el borrado adelantado de (a) es un lote de `delta_apply` normal, con su fila en el ledger) (ajustado 2026-12-29, revisión independiente). En el resto viene vacía. En una re-migración sin ledger, `engine` borra aparte y antes del primer lote, y comprueba que el rango quedó vacío (ajustado 2026-12-29, segundo Analyze, ER-26 y ER-31).
- **`CommitState{batch_id, state}`**: `state` es `not_sent | sent_unacked | committed | rolled_back`. El sidecar lo emite (a) al **enviar** el `COMMIT` (`sent_unacked`) y (b) al **recibir** la respuesta (`committed`) o al revertir (`rolled_back`). `not_sent` es el estado inicial del lote. En `CopyChunk`, el mensaje con `committed` lleva además `row_count` y `digest`, para que `engine` persista `committed` con el digest. Un corte de red con el lote en `sent_unacked` es `commit_uncertain` (propiedad 4): `engine` lo usa para la parada de emergencia (009 NC-009.7) y la reconciliación (007 NC-007.12).
- **Sin lógica de negocio** (propiedad 6): el sidecar no decide si hay ledger, no elige qué hacer con un lote incierto y no reintenta; ejecuta lo pedido y reporta el estado.

## Sonda del ledger (`LedgerProbe`)

Sirve a la reconciliación de 007 NC-007.12: que falte la fila del ledger solo prueba «no confirmado» si la transacción anterior ya no puede confirmar (ajustado 2026-12-29, revisión independiente, RI-6).

- `engine` arma `probe_statement`: una sentencia **parametrizada** con el dialecto del destino que inserta en `_dbm_batch_ledger` la `idempotency_key` **registrada** del lote.
- El sidecar la ejecuta en una transacción que **siempre se revierte**, con tope `timeout_ms`. No decide nada ni reintenta.
- `LedgerProbeResult{state}`: `exists` (clave duplicada), `absent` (la inserción fue posible) o `unknown` (tope vencido o conflicto). Qué hacer con cada uno lo decide `engine`.
- Un corte o un error que no sea ninguno de esos casos es un `Error` clasificado, y el lote sigue `commit_uncertain`.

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

Una sola suite escrita en TypeScript que habla el protocolo contra **cualquier** sidecar (caja negra) y contra el driver TS. Mismos casos para todos los lenguajes: vectores dorados de tipos por motor, tabla grande con tope de memoria, cancelación a mitad de lote, corte de red, cadena de conexión con TLS legacy (feature 005), «ledger y lote en la misma transacción» (se corta entre las filas y el ledger: no queda ninguno de los dos) y «`CommitState`» (secuencia `not_sent` → `sent_unacked` → `committed` o `rolled_back`, también con la respuesta perdida) y «`CopyChunk` completa el ledger» (la fila queda con el `row_count` y el `source_range_digest` que leyó el sidecar) y «`pre_write` en la misma transacción» (se corta antes del `COMMIT`: las filas que iba a borrar siguen ahí) y «lote vacío» (cero filas: corren `pre_write` y `ledger_write`, la fila queda con `row_count` = 0) y «`LedgerProbe`» (clave presente → `exists`; ausente → `absent`; `COMMIT` retenido que vence el tope → `unknown`; en los tres casos no queda ninguna fila nueva), NC-011.7. Un driver nuevo se considera listo solo si pasa la misma suite que los demás.
