# Especificación de Feature: Trazabilidad completa y reportes

**Rama de feature**: `002-trazabilidad-y-reportes`
**Creada**: 2026-12-12
**Estado**: Borrador
**Entrada**: Conversión de *DBMigrator — Especificación de Ejecución v5.1.0* (§10.8 auditoría, §11.9, §11.10, §15.4 trazas a prueba de caídas, §15.7, §23, §24; Fases 2 y 10–11 de §18)

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 — Reconstruir cualquier migración desde las trazas (Prioridad: P1)

Como auditor u operador quiero que cada migración quede registrada en un modelo normalizado, para responder «¿quién migró qué tabla a producción y cuándo?», «¿qué confirmaciones aceptó el operador?» o «¿se degradó TLS alguna vez?» sin depender de logs.

**Por qué esta prioridad**: el TraceStore es la fuente única de verdad de reportes, historial y auditoría; el motor (007) necesita escribir en él desde la primera ejecución.

**Prueba independiente**: tras un Run de prueba, el Run completo (plan, opciones, confirmaciones, transiciones, fases, tablas, chunks, errores, validaciones, decisiones del governor) se reconstruye íntegramente desde `trace.db`.

**Escenarios de aceptación**:
1. **Dado** un Run finalizado, **cuando** consulto las vistas `v_run_summary`, `v_table_summary`, `v_integrity_summary`, `v_error_summary` y `v_timeline`, **entonces** obtengo el estado completo sin leer logs.
2. **Dado** `sensitiveData = true`, **cuando** una fila es rechazada o divergente, **entonces** su PK se guarda cifrada y nunca se guardan datos de filas ni secretos.
3. **Dado** un cambio de estado del Run, **cuando** se persiste, **entonces** la transición queda registrada **antes** de ejecutar sus efectos (*write-ahead intent*).

---

### Historia de usuario 2 — Trazas a prueba de manipulación y de caídas (Prioridad: P1)

Como responsable de seguridad quiero que auditoría y transiciones sean *append-only* con cadena HMAC, y que las trazas sobrevivan a caídas, para detectar manipulación y no migrar nunca sin trazabilidad.

**Prueba independiente**: `UPDATE`/`DELETE` sobre tablas *append-only* falla; la cadena HMAC es verificable; con el TraceStore caído se escribe un *journal* local que se reimporta.

**Escenarios de aceptación**:
1. **Dado** `security_event` o `run_state_transition`, **cuando** intento actualizar o borrar una fila, **entonces** la operación falla (trigger).
2. **Dado** una cadena de eventos de seguridad, **cuando** se verifica, **entonces** cada entrada incluye el HMAC de la anterior y una alteración se detecta.
3. **Dado** que `trace.db` no está disponible, **cuando** el motor sigue emitiendo eventos, **entonces** main escribe en `trace-journal-<runId>.ndjson` y lo reimporta al recuperarse; si tampoco hay disco, el Run se pausa.
4. **Dado** un evento crítico (intención DDL, commit de lote, transición), **cuando** se emite, **entonces** el motor espera el `Ack` de persistencia antes de continuar.

---

### Historia de usuario 3 — Reporte final claro, completo y verificable (Prioridad: P1)

Como operador quiero un reporte final en lenguaje claro con semáforo y 15 secciones, exportable a HTML, PDF, JSON y CSV, para decidir si la migración fue correcta y qué hacer después.

**Prueba independiente**: el reporte generado contiene las 15 secciones, ningún secreto ni dato de fila, y «Verificar reporte» recalcula la firma.

**Escenarios de aceptación**:
1. **Dado** un Run terminado, **cuando** se construye el reporte, **entonces** se genera solo desde el TraceStore y contiene las 15 secciones en el orden de §24.2.
2. **Dado** un problema, **cuando** se muestra, **entonces** se presenta como *Qué pasó / Impacto / Qué hacer*.
3. **Dado** un reporte exportado, **cuando** se registra, **entonces** lleva SHA-256 y HMAC en la tabla `report` y «Verificar reporte» valida la autenticidad.
4. **Dado** un reporte HTML, **cuando** se abre sin Internet, **entonces** es autocontenido (CSS/SVG en línea, sin scripts ni recursos externos) y legible al imprimir en A4.

---

### Historia de usuario 4 — Resultados e Historial (Prioridad: P2)

Como operador quiero ver el resultado de una migración con acciones contextuales y consultar/clonar migraciones anteriores, para repetir procesos y auditar el pasado.

**Prueba independiente**: E2E del Historial con filtros, detalle y clonado de plan; la pantalla de Resultados muestra el semáforo y las acciones.

**Escenarios de aceptación**:
1. **Dado** una migración finalizada, **cuando** abro Resultados, **entonces** veo el semáforo, la frase del resumen ejecutivo, pestañas por sección y tarjetas *Qué pasó / Impacto / Qué hacer* con su botón de acción.
2. **Dado** el Historial, **cuando** filtro por fecha, estado, origen, destino o entorno, **entonces** la tabla paginada responde y permite ver reporte, clonar y exportar trazas.

---

### Historia de usuario 5 — Niveles de detalle, retención y TraceStore externo (Prioridad: P3)

Como administrador quiero ajustar el nivel de detalle y la retención de trazas, rotar el archivo firmado y, opcionalmente, centralizar la auditoría en una BD externa, para controlar tamaño y cumplir políticas corporativas.

**Escenarios de aceptación**:
1. **Dado** `standard`, `detailed` o `forensic`, **cuando** corre un Run, **entonces** se registra lo definido en §23.4 y siempre las transiciones, intenciones DDL, chunks, intentos, errores, validaciones, decisiones del governor, confirmaciones y eventos de seguridad.
2. **Dado** «Rotar archivo de trazas» sin nada abierto (NC-002.13), **cuando** se ejecuta, **entonces** el archivo actual se exporta, firma y archiva como `trace-<fecha>.db` (solo lectura) y el nuevo `trace.db` continúa la cadena HMAC. Con trabajo abierto se rechaza con la lista (ajustado 2026-12-29, tercer Analyze, TA-07).
3. **Dado** la retención (90 días por defecto, desde el fin del Run) de tablas de alto volumen, **cuando** se purga, **entonces** no se toca ningún Run abierto, la purga queda registrada en `security_event` y `security_event`/`run_state_transition` nunca se borran desde la app (ajustado 2026-12-29, tercer Analyze, TA-02).

### Casos límite

- Journal local de contingencia y *Ack* con timeout de 10 s (→ pausa).
- Columna `fidelity` con solo `EXACT|LOSSY` frente a columnas `UNSUPPORTED` excluidas.
- Run reanudado: cadena de Runs (`parent_run_id`) y reporte con la cadena.
- Reportes con datos sensibles: el muestreo de diferencias solo se incluye si el usuario lo habilita y en un reporte cifrado.
- Exportación a SIEM (JSON/CSV) de trazas de un Run.
- Paquete de diagnóstico: no debe contener secretos (verificado por test).

## Requisitos *(obligatorio)*

### Requisitos funcionales

**TraceStore**
- **FR-001**: El sistema DEBE exponer un puerto `TraceStore` con un adaptador SQLite local por defecto (`userData/trace/trace.db`, WAL, `foreign_keys=ON`) y un adaptador opcional a BD externa vía plugins. [§23.1]
- **FR-002**: El modelo DEBE estar en 3FN, con catálogos separados sembrados desde constantes del código (verificado por test), claves foráneas en todas las relaciones y tiempos en UTC (ISO-8601) más reloj monotónico para duraciones. [§23.1]
- **FR-003**: Las trazas NUNCA DEBEN contener datos de filas ni secretos; las PK de filas rechazadas/divergentes se cifran cuando `sensitiveData = true`. [§23.1]
- **FR-004**: `security_event` y `run_state_transition` DEBEN ser *append-only*; `security_event` DEBE encadenar HMAC (cada entrada incluye el HMAC de la anterior). [§23.1, §10.8, §23.3]
- **FR-005**: Solo el proceso main DEBE escribir en `trace.db` (escritor único). [§23.1, §12.2]
- **FR-006**: El `TraceWriter` DEBE escribir en lotes (250 ms o 500 eventos), con eventos críticos síncronos y `Ack`; ante TraceStore caído DEBE usar el *journal* `trace-journal-<runId>.ndjson` y reimportarlo; sin disco, DEBE pausar el Run. [§23.5, §15.4]
- **FR-007**: El sistema DEBE soportar los niveles `standard`/`detailed`/`forensic` y registrar siempre el conjunto mínimo de §23.4. [§23.4]
- **FR-008**: El sistema DEBE aplicar retención configurable (90 días por defecto, contados desde el fin del Run) a tablas de alto volumen con purga registrada, sin tocar nunca las filas de un Run abierto, y DEBE ofrecer rotación firmada del archivo de trazas preservando la continuidad de la cadena HMAC, que se rechaza mientras quede trabajo abierto (NC-002.13). [§23.5] (ajustado 2026-12-29, tercer Analyze, TA-02 y TA-07)
- **FR-009**: El sistema DEBE ofrecer vistas de lectura (`v_run_summary`, `v_table_summary`, `v_integrity_summary`, `v_error_summary`, `v_timeline`) y exportación de trazas (JSON/CSV) para SIEM. [§23.5, §12.1 `trace:export`]
- **FR-010**: El sistema DEBE registrar las acciones auditadas de §10.8 (perfiles, test de conexión, preview, confirmación, inicio/pausa/reanudación/cancelación/fin de Run, rollback, parada de emergencia, cambios de configuración, desbloqueo del vault, exportaciones). [§10.8]

**Reporte**
- **FR-011**: `BuildReport` DEBE construir un `RunReport` tipado solo desde el TraceStore. [§24.1]
- **FR-012**: El sistema DEBE renderizar el reporte en pantalla, HTML autocontenido, PDF (A4; maquetador Rust de la feature 012, FR-015), JSON (con `reportSchemaVersion`) y CSV por tabla (UTF-8 con BOM). [§24.1]
- **FR-013**: El reporte DEBE incluir las 15 secciones de §24.2 en ese orden y cumplir las reglas de legibilidad de §24.3 (español claro, formato `es-AR`, *Qué pasó/Impacto/Qué hacer*, accesible AA, imprimible A4). El mapa de dependencias de 006 FR-010 es una subsección de «Objetos no migrados» (§24.2 punto 13), no una sección 16. [§24.2–24.3] (ajustado 2026-12-28, Analyze, AN-45)
- **FR-014**: Cada reporte exportado DEBE registrar SHA-256 y HMAC en `report`, y la app DEBE permitir «Verificar reporte». [§24.1, §9.6]
- **FR-015**: El reporte NO DEBE incluir datos de filas ni secretos, salvo muestreo de diferencias habilitado explícitamente en un reporte cifrado. [§24.3]

**Pantallas y diagnóstico**
- **FR-016**: La pantalla de Resultados DEBE mostrar el reporte completo, estado final, duración, filas migradas/rechazadas, advertencias, validación por tabla y las acciones de §11.9. [§11.9, §27.5]
- **FR-017**: La pantalla de Historial DEBE listar Runs con filtros (fecha, estado, origen, destino, entorno), detalle (plan, reporte, auditoría) y clonado de plan. [§11.10]
- **FR-018**: «Exportar diagnóstico» DEBE generar un zip con logs redactados, trazas del Run (sin datos de filas), versión, entorno y configuración (sin secretos). [§15.7]

### Entidades clave

- **Catálogos**: `engine`, `run_status`, `phase_type`, `strategy_type`, `severity`, `event_type`, `error_category`, `validation_type`, `security_action`, `chunk_status`.
- **Contexto**: `operator`, `host_environment`, `connection_endpoint` (sin secretos).
- **Plan**: `plan`, `plan_version` (inmutable, con hash SHA-256).
- **Run**: `migration_run`, `run_option`, `run_confirmation`, `run_state_transition`, `run_phase`, `ddl_statement`.
- **Datos**: `run_table`, `column_mapping`, `table_chunk`, `chunk_attempt`, `batch` (NC-002.3), `row_reject`.
- **Validación**: `validation_check`, `validation_result`.
- **Observabilidad**: `error_record`, `event`, `event_attribute`, `resource_sample`, `load_probe_sample`, `throttle_decision`.
- **Seguridad y reportes**: `security_event`, `report`.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: Cada Run de prueba es reconstruible íntegramente desde el TraceStore. [§20]
- **SC-002**: `UPDATE`/`DELETE` sobre tablas *append-only* falla; la cadena HMAC es verificable; el *journal* se reimporta tras simular TraceStore no disponible. [AC Fase 2]
- **SC-003**: El reporte contiene las 15 secciones y ningún secreto ni dato de fila (verificado por test con «canarios»). [AC Fase 10, §20]
- **SC-004**: El historial con filtros y la clonación de plan funcionan (E2E). [AC Fase 11]
- **SC-005**: El paquete de diagnóstico no contiene secretos (test). [§15.7]

## Supuestos

- Un único proceso main por instalación escribe en el TraceStore local; la ejecución multinodo (v2) usará un TraceStore central.
- La clave HMAC por instalación se crea en el primer uso y vive en el `SecretVault` (feature 003). La entrega 008 T026 en la Etapa 2 y con ella se firma la cadena de la traza (NC-008.6).

## Aclaraciones (todas resueltas)

- [RESUELTO 2026-12-12: NC-002.1 — `plan.created_by` pasa a `TEXT REFERENCES operator(id)`.]
- [RESUELTO 2026-12-12: NC-002.2 — Orden ejecutable de creación: catálogos → `operator`, `host_environment`, `connection_endpoint` → `plan`, `plan_version` → `migration_run` → `run_option`, `run_confirmation`, `run_state_transition` → **`error_record`** → `run_phase` → **`run_table`** → `ddl_statement` → `column_mapping` → `table_chunk` → `chunk_attempt` → `batch` → `row_reject` → `validation_check` → `validation_result` → `event` → `event_attribute` → muestras y decisiones → `security_event` → `report`. Un test crea el esquema con `PRAGMA foreign_keys = ON` y falla si alguna referencia apunta a una tabla aún no creada.]
- [RESUELTO 2026-12-12: NC-002.3 — `batch` es **obligatorio en todos los niveles** con las columnas que necesita la recuperación: `idempotency_key TEXT NOT NULL UNIQUE`, `source_range_digest TEXT`, `rows_expected`, `rows_read`, `rows_written`, `rows_confirmed`, `commit_state TEXT NOT NULL CHECK (commit_state IN ('pending','committed','uncertain','rolled_back'))` `attempts`, `range_start` y `range_end` (límites del rango del lote, en JSON) y `validation_status` (`pending | verified | mismatch | unverifiable`, o `NULL` = no aplica, en los lotes fuera de 008 NC-008.11). Con `sensitiveData=true`, los valores de clave de `range_start` y `range_end` se guardan cifrados, igual que `row_reject.pk_value_enc`. `source_range_digest` y las columnas de conteo del origen admiten `NULL` solo en el lote de un bombeo directo (`CopyChunk`, NC-007.24): la intención se registra antes de leer, y los valores se completan con `CommitState{committed}` o `ChunkResult` o, tras un corte, con la fila del ledger. Un `CHECK` exige `source_range_digest` en todo lote `committed` (ajustado 2026-12-29, segundo Analyze, ER-09). Los tiempos (`read_ms`, `transform_ms`, `write_ms`, `commit_ms`) se registran solo en `detailed` y `forensic`. Volumen esperado: una fila por lote (100 M filas con lotes de 10 k = 10 k filas), aceptable.]
- [RESUELTO 2026-12-12: NC-002.4 — `phase_type` = los 12 `PhaseCode` de NC-007.3 y NC-007.4. `chunk_status` = `pending`, `reading`, `writing`, `committed`, `verified`, `failed`, `commit_uncertain`, `skipped`, `cancelled` (más `leased` reservado para v2 multinodo). Ambas listas son constantes en `src/backend/domain/` y siembran los catálogos (un test verifica que coinciden).]
- [RESUELTO 2026-12-12: NC-002.5 — `column_mapping.fidelity` admite `EXACT|LOSSY|UNSUPPORTED`. La marca de exclusión es la columna que ya existe, `is_excluded`, con `CHECK (is_excluded IN (0,1))`; no se agrega `excluded`. Una columna `UNSUPPORTED` solo puede existir en un Run con `is_excluded = 1` (la excluyó el usuario); el reporte la lista como «columna no migrada». (ajustado 2026-12-28, Analyze, AN-46)]
- [RESUELTO 2026-12-12: NC-002.6 — Se agrega `schema_object_status (id TEXT PRIMARY KEY, run_id TEXT NOT NULL REFERENCES migration_run(id), object_type TEXT NOT NULL, source_schema TEXT, source_name TEXT NOT NULL, status TEXT NOT NULL, reason TEXT, ddl_sha256 TEXT)`, con `status` restringido a los seis valores de `SchemaObjectStatus` (§9.13). Alimenta «Objetos no migrados» (§24.2 punto 13).]
- [RESUELTO 2026-12-12: NC-002.7 — No son equivalentes. `tablePlanId` es el id estable de la tabla dentro del plan (sobrevive a reanudaciones); `run_table.id` es la instancia de esa tabla en un Run. Se agrega `run_table.table_plan_id TEXT NOT NULL` y las claves de idempotencia (§9.10) usan `tablePlanId`. El esquema suma además: `run_table.target_rows_final` (conteo con el que el Run dejó la tabla; `NULL` si no lo hay; NC-007.25), `run_table.target_rows_before` (conteo del destino antes del primer efecto del Run en la tabla; 019 NC-019.15), `run_table.data_route` (`normal | direct_copy`, por defecto `normal`; NC-007.24), `run_table.status` restringido a `pending | running | completed | completed_with_warnings | failed | skipped | manual_intervention_required | rolled_back` (NC-007.27), y `table_chunk.generation` y `table_chunk.auto_remigrated`, los dos `NOT NULL` y por defecto 0 (NC-007.23). `batch.validation_status` (NC-002.3) admite `NULL`, que significa «no aplica»: lo llevan los lotes fuera de 008 NC-008.11 (ajustado 2026-12-29, segundo Analyze, ER-45).]
- [RESUELTO 2026-12-12: NC-002.8 — La curva de avance va en §24.2 punto 12 («Rendimiento»), porque es una serie de tiempo; el punto 5 (línea de tiempo) muestra solo los hitos de fase.]
- [RESUELTO 2026-12-12 (opción recomendada): NC-002.9 — Se agregan canales IPC: `results:revalidate`, `results:rerunFailedTables`, `results:dropOldTables` (borra las tablas `_dbm_old_*` y `_dbm_bak_*` que la traza registra para el Run, con su sufijo, nunca por patrón de nombre, NC-007.26; las de una cadena de 017 sin terminar siguen su retención, y el backup de una cadena `failed`, o `cancelled` con al menos un delta aplicado, se conserva hasta que la persona lo descarte; al cancelar se avisa (ajustado 2026-12-29, revisión independiente, RI-11)), `results:listRejects` (paginado), `results:regenerateReport` (NC-002.11; caso de uso `RegenerateReport`, 002 T038), `results:discardResume` (descartar la reanudación, con confirmación tipada; NC-002.13; caso de uso en 007 T044) (ajustado 2026-12-29, tercer Analyze, TA-07) y `trace:rotate` (se rechaza, con la lista, mientras quede trabajo abierto; NC-002.13, ajustado 2026-12-29, tercer Analyze, TA-07). Los que escriben o borran en una base pasan por `OperationAuthorizer` (NC-001.9) con confirmación tipada (NC-003.1). Esta feature entrega solo los canales; los casos de uso son de 007 T044 y 008 T028, salvo `RegenerateReport`, que es de 002 T038. (ajustado 2026-12-28, Analyze, AN-33) (ajustado 2026-12-29, segundo Analyze, ER-15)]
- [RESUELTO 2026-12-19 (opción recomendada, reauditoría, hallazgos 5 y 21): NC-002.12 — **Estado de lote `partial` y limpieza del ledger.** (1) `batch.commit_state` suma el valor **`partial`** (`CHECK (commit_state IN ('pending','committed','uncertain','rolled_back','partial'))`): un lote en un motor `transactionalWrites: none` (NC-004.11) cuya escritura se cortó a mitad, con una parte de las filas ya en el destino. Se reanuda con el reemplazo idempotente por clave del chunk entero (007 NC-007.15 (c)) o pasa a `manual_intervention_required`. El reporte lo muestra como lote incierto parcial. Esto ajusta la lista de NC-002.3. (2) `results:dropOldTables` (NC-002.9) borra también las filas del ledger `_dbm_batch_ledger` de los Runs fuera de retención, y las de un Run cerrado cuya reanudación se descartó (NC-002.13) aunque siga en retención, y la tabla cuando queda vacía (NC-007.16) (ajustado 2026-12-29, tercer Analyze, TA-07). Un Run `completed`, `completed_with_warnings` o `rolled_back` no deja filas, porque las borra el final del Run o del rollback (007 NC-007.12): no frena la rotación. Si ese borrado final falla, esta acción lo reintenta, también dentro de la retención (ajustado 2026-12-29, tercer Analyze, TA-07). El ledger queda exceptuado, como objeto auxiliar, de la regla de la feature 019 sobre tablas ajenas al plan. La limpieza **nunca** borra filas de un Run abierto (NC-002.13), aunque esté fuera de retención. Un `DROP` del ledger cortado se repite solo si la tabla está vacía. (ajustado 2026-12-29, segundo Analyze)]
- [RESUELTO 2026-12-12 (opción recomendada): NC-002.10 — v1: escritor único (`core`) y una sola cadena HMAC. Diseño para v2 (multinodo y TraceStore externo): una cadena HMAC **por escritor** (nodo), ordenada por `(nodo, secuencia)`, más un ancla periódica que el coordinador escribe con la raíz de Merkle de las cabezas de todas las cadenas. Así no hay carreras: nadie escribe en la cadena de otro.]

- [RESUELTO 2026-12-12 (opción recomendada): NC-002.11 — Orden: `validating` (L0–L7) → generación del reporte **dentro de la fase `finalization`**, con el Run todavía en `validating` → al escribirse el reporte la barra llega a 100% y el Run pasa a `completed` o `completed_with_warnings`. Si el reporte falla, los datos ya están validados: el Run termina `completed_with_warnings` con la advertencia «reporte no generado» y una acción para regenerarlo.]
- [RESUELTO 2026-12-29 (opción recomendada, tercer Analyze de Spec-kit, TA-02 y TA-07; ratificada por Gerardo el 2026-12-31): NC-002.13 — **Retención y rotación no tocan trabajo abierto.** **Run abierto** (definición única; las demás features la citan): un Run en un estado no terminal que ya empezó (de `preflight` en adelante), en `manual_intervention_required` o `rollback_failed`, o con algún lote `uncertain` o `partial` sin resolver y la reanudación sin descartar, o que pertenece a una cadena de 017 no terminal, o a una cadena `failed` o `cancelled` cuyo backup todavía no se descartó. **Descartar la reanudación**: en un Run `failed` o `cancelled`, la persona lo pide en Resultados, con confirmación tipada (`results:discardResume`; caso de uso en 007 T044). Registra `migration_run.resume_discarded_at` y desde ahí no se puede reanudar ni reprocesar (el primer efecto de un rollback también lo registra, 007 NC-007.1). Con lotes `uncertain` o `partial`, es lo que cierra el Run. Cerrar un Run por `manual_intervention_required → failed` con su confirmación tipada (007 NC-007.1) registra lo mismo. (1) **Retención**: los 90 días se cuentan desde el **fin del Run**, no desde la fecha de la fila. Nunca purga filas de un Run abierto. Un Run abierto más viejo que la retención se lista en pantalla para que la persona lo cierre; no se borra solo. La lista ofrece descartar la reanudación cuando corresponde. Un Run cerrado pierde su `batch` entero, nunca una parte: antes de borrar la primera fila se registra `migration_run.batch_purged_at` y desde ese momento el Run no se puede reanudar ni admite `rerunFailedTables` ni `revalidate` (se rechaza con un mensaje claro). Si la purga se corta, se repite. (2) **Rotación** (`trace:rotate`): se rechaza, con la lista, mientras haya un Run abierto, un Run en curso, una comparación en curso o `paused` (018; la persona la termina o la cancela), *triggers* o restricciones pendientes de reactivar, o tablas auxiliares `_dbm_stage_*`, `_dbm_old_*` o `_dbm_bak_*`, o filas del ledger sin descartar, registradas en ese archivo: el archivo nuevo no las conocería. Un ledger vacío no frena. Un Run `scheduled` no frena: pasa a `cancelled` con motivo `trace_rotated` y la programación (App DB), si sigue `active`, crea la misma ocurrencia, con el mismo instante, en el archivo nuevo. Los planes y Runs en `draft`, `validated` o `confirmed` quedan archivados como están. Los archivos archivados se abren solo para leer: ver reportes, exportar y verificar; de sus Runs no hay reanudación, rollback ni reproceso, y la confirmación de la rotación lo dice. Al crear el archivo nuevo se copian, en la misma transacción y con los mismos ids, las filas de `plan`, `plan_version`, `connection_endpoint` y `operator` que usa toda programación `active` (016). La **rotación cortada** se resuelve así: antes de empezar se registra la intención en la App DB, con pasos repetibles. Al arrancar, antes de cualquier otra escritura, se la termina o se la deshace (los comandos de solo consulta no la tocan). (3) La **clave HMAC de un Run** y su **clave de datos** (008 NC-008.6) se borran con la misma regla: nunca las de un Run abierto.]
