# Fases del Run, arquitectura de datos, hot path, resiliencia y objetivos de rendimiento

> **Fuente**: *DBMigrator — Especificación de Ejecución para Claude Code v5.1.0*: §9 (encabezado) (líneas 892–892); §9.2 (líneas 908–937); §9.3 (líneas 939–968); §9.5 (líneas 986–997); §9.7 (líneas 1037–1042); §9.8 (líneas 1044–1047).
> **Texto sin modificar** (las referencias «Sección N» apuntan a la numeración del documento original; ver `README.md` → mapa de trazabilidad).

## 9. MOTOR DE MIGRACIÓN: VOLUMEN, EFICIENCIA E INTEGRIDAD

### 9.2 Fases (cada una idempotente, trazada y con checkpoint)
1. **Preflight** (nunca escribe; reglas componibles, una clase por regla):
   - Conectividad, versiones soportadas según el manifest, TLS.
   - Permisos mínimos (origen: lectura; destino: lo que exige la estrategia). Advertir si el usuario de origen puede escribir.
   - Origen ≠ destino (comparar identificador de servidor + base).
   - Colisiones en destino, espacio disponible estimado vs. volumen estimado (+ índices ~30–50% extra).
   - Mapeo sin `UNSUPPORTED`; ciclos de FK.
   - **Plan de consulta**: `EXPLAIN` de la consulta de chunk en origen; si no usa índice (full scan por chunk), advertir/bloquear según configuración.
   - **Salud del servidor productivo** (Sección 22): conexiones disponibles, lag de réplica, carga actual, retención de undo (Oracle), etc.
   - Huella del esquema origen (hash del DDL introspectado) para detectar cambios de esquema durante el run.
   - **Colisiones por colación**: PK/unique de texto que en el destino serían duplicadas por diferencias de mayúsculas o acentos (por ejemplo, origen sensible a mayúsculas → destino insensible). Se detectan con una consulta de agrupación en el origen y bloquean la tabla hasta que el usuario decida.
   - Valores no representables en el destino detectados por muestreo (fechas cero, `infinity`, unsigned fuera de rango, longitudes que exceden).
   - Para `append`/`upsert`: conflictos de PK esperados con datos existentes en destino (muestreo + conteo).
   - Zona horaria y encoding de ambos servidores; diferencia de reloj entre el equipo y los servidores (advertencia si > 5 s).
   - `max_connections` disponibles vs. conexiones que usará el Run.
   - Compatibilidad de versión de la app si se trata de una reanudación (el Run debe reanudarse con la misma versión mayor de la app; la actualización automática se bloquea mientras haya Runs no terminales).
2. **Baseline del origen**: conteos y perfiles agregados por tabla (nivel L0 de validación, 9.6).
3. **Backup / punto de restauración** del destino: obligatorio y verificable para estrategias destructivas sobre producción, salvo excepción administrativa explícita, aprobada y registrada. `staging_swap` satisface rollback inmediato solo si el rename atómico fue verificado y se conserva la versión anterior.
4. **Schema**: crear tablas destino (o tablas *staging* `_dbm_stage_<tabla>` si se usa la estrategia staging-swap) solo con PK.
5. **Planificación de chunks** (perezosa, Sección 9.3).
6. **Data**: pipelines de chunks en paralelo, bajo el Load Governor.
7. **Constraints e índices**: índices secundarios, uniques, checks, FK; validación de FK.
8. **Secuencias/identity**: resincronizar.
9. **Cut-over** (solo staging-swap): renombrado atómico de staging a definitivo; la versión anterior se conserva como `_dbm_old_<tabla>` hasta que el usuario la elimine.
10. **Validación de integridad** (Sección 9.6).
11. **Finalización**: estadísticas (`ANALYZE`/`UPDATE STATISTICS`), verificación de que no quedaron sesiones abiertas con `application_name = DBMigrator`, reporte (Sección 24), cierre.

**Dry-run (simulación)**: ejecuta preflight completo, baseline L0, genera todo el DDL y lo valida (en motores con DDL transaccional, ejecutándolo dentro de una transacción que se revierte; en los demás, solo validación sintáctica con el parser del dialecto), calcula los chunks de las 3 tablas más grandes, procesa una muestra de 10.000 filas por tabla por el pipeline completo **sin escribir** (decodificación, transformación, codificación, hash) y ejecuta `EXPLAIN` de las consultas. Nunca escribe datos en el destino. El resultado es un reporte de simulación con el mismo formato que el reporte final.

**Medir velocidad** (`plan:measureSpeed`): lee durante 15 s desde la tabla más grande (respetando el governor) y, solo si el usuario lo autoriza y el destino no es `production`, escribe en una tabla temporal `_dbm_speedtest_<id>` que se elimina al terminar. Si el destino es producción, solo se mide la lectura y se estima la escritura con un factor documentado.

### 9.3 Arquitectura de datos para MB → GB → TB → PB (memoria acotada)

**Principio rector: el uso de memoria es O(1) respecto del tamaño de los datos.** La memoria total está acotada por `workers × (buffer de lectura + buffer de escritura)` y por un presupuesto global configurable. Nunca depende de la cantidad de filas.

Prohibiciones (verificadas en code review y con tests de memoria):
- `SELECT *` sin chunk, `.all()`, `fetchAll`, `toArray()`, `rows.push()` acumulativo, `Buffer.concat` de toda una tabla, `JSON.stringify` de resultados completos.
- Cargar listas de todos los chunks de una tabla en memoria (se generan de forma perezosa y se persisten en el TraceStore).
- Cargar LOBs enteros por encima de `lobInlineThreshold` (por defecto 1 MB): se transmiten como stream.

**Unidad de trabajo: el Chunk**
- Un chunk es un rango de clave (`(start, end]`) de tamaño objetivo configurable por **bytes** (por defecto 128 MB) y acotado en filas (por defecto máx. 1.000.000).
- El `ChunkBoundaryProvider` del plugin calcula el siguiente límite bajo demanda (keyset sobre el índice de la PK, rangos físicos `ctid`/`ROWID`, o `_id`).
- Cada chunk se registra en `table_chunk` (Sección 23) **antes** de procesarse: estado, rango, intentos, digests. Esto permite reanudar con granularidad de chunk, reintentar solo chunks fallidos y, en v2, distribuir chunks entre varios nodos mediante *leases* (`lease_owner`, `lease_expires_at`).
- Dentro de un chunk, la lectura se hace en **lotes** (batches) por bytes; cada lote se escribe en una transacción del destino (o un chunk = una transacción si `transactionScope = per_chunk`).

**Pipeline por chunk (Pipes and Filters, con backpressure de punta a punta)**
```
RowReader ─▶ Decoder ─▶ Transformer ─▶ CanonicalHasher ─▶ Encoder ─▶ BulkWriter
 (plugin)    (plugin)   (genérico)     (genérico, en vuelo) (plugin)   (plugin)
```
- Implementado con `stream.pipeline` / async iterators y `highWaterMark` en **bytes**.
- El lector no pide el siguiente lote hasta que el escritor confirma el anterior.
- **Memory Governor** global: semáforo de bytes; cada lote "reserva" su tamaño antes de leerse y lo libera al confirmarse en destino. Si el presupuesto está agotado, los lectores esperan.
- **Tamaño de lote adaptativo** por bytes y por latencia: objetivo 0,5–2 s por lote; se reduce ante timeouts o presión de memoria y crece si sobra margen; nunca supera `maxParamsPerStatement` del destino.
- **Sin spill a disco** por defecto (la backpressure lo hace innecesario). Solo se usa disco para: archivos de rechazos, backups previos y staging de MERGE del lado del servidor.

**Paralelismo en tres niveles** (todos limitados por el Load Governor de producción):
1. Entre tablas (por defecto 2).
2. Entre chunks de una misma tabla grande (por defecto 2, máx. configurable).
3. CPU (decodificación/hash/transformación) en `worker_threads`.

### 9.5 Eficiencia del código en el camino caliente (hot path)
- Filas como **arrays** (`rowMode: 'array'`, `rowsAsArray`, `arrayRowMode`, `OUT_FORMAT_ARRAY`, `.raw()`), nunca objetos por fila.
- Convertidores por columna **precompilados una vez por tabla** (array de funciones), no `switch` por valor en cada fila.
- Sin regex, sin `try/catch` por valor, sin closures nuevas por fila, sin `Object.keys` en el hot path.
- Reutilizar buffers (`Buffer.allocUnsafe` + pool) en los encoders; escribir formatos binarios nativos (COPY binary de PG) cuando existan.
- Entre hilos, transferir `ArrayBuffer` como *transferables* (cero copia); nunca *structured clone* de arrays de objetos.
- Hash incremental en streaming (`crypto.createHash('sha256').update()`), aprovechando la aceleración por hardware de OpenSSL.
- Fast path *passthrough* entre motores iguales cuando no hay transformación.
- Compresión del protocolo (por ejemplo `compress` de MySQL) opcional cuando hay WAN.
- Cero `await` innecesarios por fila: el trabajo asíncrono se hace por lote.
- **Benchmarks en CI** (`tests/bench`): si el throughput cae más de 10% o la memoria pico sube más de 15% respecto de la línea base, el pipeline falla.
- Perfilado documentado con `--cpu-prof` y `--heap-prof` en `docs/PERFORMANCE.md`.

### 9.7 Resiliencia (resumen; detalle en Sección 15)
- Reintentos con backoff exponencial + jitter solo para errores transitorios (clasificados por el `ErrorClassifier` del plugin).
- Circuit breaker por endpoint.
- Checkpoint por lote confirmado y por chunk.
- Reanudación idempotente: con PK, desde el último límite confirmado; sin PK, el chunk/tabla se trunca y se recarga.
- Antes de reanudar: verificar hash del plan, huella del esquema origen y conteo del destino en el chunk en curso.

### 9.8 Objetivos de rendimiento (orientativos, medir en `tests/bench`)
- ≥ 50.000 filas/s en tablas estrechas en red local y ≥ 200 MB/s en tablas anchas PG→PG con COPY binario.
- Memoria pico del proceso motor ≤ presupuesto configurado + 150 MB, independiente del tamaño de la tabla (test con 100M filas).
- UI responde en < 100 ms durante la migración.
