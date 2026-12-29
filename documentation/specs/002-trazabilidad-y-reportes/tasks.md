---
description: "Lista de tareas de la feature 002 — Trazabilidad y reportes"
---

# Tareas: Trazabilidad completa y reportes

**Entrada**: `documentation/specs/002-trazabilidad-y-reportes/`
**Prerrequisitos**: feature 001 (Fases 1–2 de preparación y fundacional); plan.md, spec.md
**Origen**: Fase 2 (TraceStore, App DB, configuración, IPC), parte de la Fase 10 (reporte, Resultados) y Fase 11 (Historial)
**Formato**: `- [ ] T### [P?] [US#] Descripción con ruta`
**Etapas** (`documentation/ROADMAP.md`): Etapa 2 (incluye T037 y T038), salvo T036 (Etapa 4) y T035 (Etapa 10).

## Fase 1: Preparación

- [ ] T001 [P] Definir el puerto `TraceStore` con TSDoc en `src/backend/application/ports/TraceStore.ts` y `InMemoryTraceStore` (fake) para tests
- [ ] T002 [P] Crear las migraciones SQL en `src/backend/infrastructure/trace-store/sqlite/migrations/001_init.sql` a partir de §23.3 con los ajustes de NC-002.1, 002.2, 002.3, 002.5, 002.6 y 002.7 (ya incorporados en `spec.md`; el trabajo es la migración). **Salida**: `tests/unit/infrastructure/trace-store/schema-order.test.ts` crea el esquema con `PRAGMA foreign_keys = ON` y falla si una referencia apunta a una tabla aún no creada (NC-002.2); el mismo test verifica `created_by → operator(id)`, `fidelity`/`is_excluded`, `host_environment.shell_version` (reemplaza a `electron_version`), `schema_object_status` y `run_table.table_plan_id`, y que `batch` trae las columnas obligatorias de NC-002.3, con `source_range_digest` `NULL` solo mientras el lote no está `committed` (ER-09); `batch.range_start`, `range_end` (JSON, claves cifradas con `sensitiveData=true`) y `validation_status` (`pending|verified|mismatch|unverifiable`, admite `NULL` = no aplica, en lotes fuera de 008 NC-008.11), y `run_table.target_rows_before`; y las columnas nuevas `table_chunk.generation` y `auto_remigrated` (0), `run_table.target_rows_final` y `run_table.data_route` (`normal|direct_copy`), y el `CHECK` de `run_table.status` con los estados de NC-007.27 (constante de dominio; ER-45) (test de esquema)
  - Campos con restricciones (`data-model.md`, con lo que cambian las NC): `code` único en los diez catálogos; `operator` único por (`os_user`, `os_domain`, `hostname`); `plan_version` único por (`plan_id`, `version`) e inmutable; `run_option` clave (`run_id`, `key`); `run_state_transition` y `security_event` *append-only*; `security_event.hmac` `NOT NULL`; `ddl_statement.side` ∈ `source|target`; `column_mapping.fidelity` ∈ `EXACT|LOSSY|UNSUPPORTED` y `column_mapping.is_excluded` 0/1 (NC-002.5); `run_table` único por (`run_id`, `source_schema`, `source_name`) y `table_plan_id` `NOT NULL` (NC-002.7); `table_chunk` único por (`run_table_id`, `ordinal`); `chunk_attempt` único por (`chunk_id`, `attempt_no`); `batch.idempotency_key` único y `NOT NULL`, `batch.source_range_digest` `NOT NULL` en los lotes `committed` (NC-002.3), `batch.commit_state` ∈ `pending|committed|uncertain|rolled_back|partial` (NC-002.3, NC-002.12); `event_attribute` clave (`event_id`, `key`); `schema_object_status.status` ∈ los seis valores de `SchemaObjectStatus` (NC-002.6); `report.content_sha256` y `report.hmac` `NOT NULL`

## Fase 2: Fundacional

- [ ] T003 Sembrar catálogos desde constantes de código (`RUN_STATUSES` y demás) y test de coincidencia en `tests/unit/infrastructure/trace-store/catalog-seed.test.ts` *(depende de NC-002.4)*
- [ ] T004 [P] Implementar HMAC/SHA-256 en `src/backend/infrastructure/crypto/` con tests de vectores conocidos
- [ ] T005 Implementar el adaptador SQLite (WAL, `foreign_keys=ON`) en `src/backend/infrastructure/trace-store/sqlite/`

**Checkpoint**: se puede escribir y leer trazas.

---

## Fase 3: Historia 1 — Reconstruir una migración desde las trazas (P1)

### Pruebas (primero)
- [ ] T006 [P] [US1] Test de contrato del `TraceStore` (escritura/lectura de todas las entidades) en `tests/contract/trace-store.contract.test.ts`
- [ ] T007 [P] [US1] Test: transición persistida antes de efectos (*write-ahead*) en `tests/unit/application/run-transition-intent.test.ts`
- [ ] T008 [P] [US1] Test: PK de filas rechazadas cifrada con `sensitiveData=true`; nunca datos de filas ni secretos

### Implementación
- [ ] T009 [US1] Implementar escritura de entidades de contexto, plan y Run en el adaptador SQLite
- [ ] T010 [US1] Implementar vistas `v_run_summary`, `v_table_summary`, `v_integrity_summary`, `v_error_summary`, `v_timeline`
- [ ] T011 [US1] Documentar consultas de auditoría de ejemplo (§23.5) y exponer `trace:export` (JSON/CSV)

---

## Fase 4: Historia 2 — Trazas a prueba de manipulación y caídas (P1)

### Pruebas
- [ ] T012 [P] [US2] Test: `UPDATE`/`DELETE` en tablas *append-only* fallan (AC-F2-1)
- [ ] T013 [P] [US2] Test: cadena HMAC verificable y detección de alteración (AC-F2-2). La cadena usa la clave por instalación (NC-008.6); depende de 008 T026
- [ ] T014 [P] [US2] Test de caos: `trace.db` no disponible → journal → reimportación (AC-F2-3)

### Implementación
- [ ] T015 [US2] Triggers *append-only* en la migración SQL, incluido `trg_transition_no_delete` sobre `run_state_transition`. **Salida**: T012 rechaza `UPDATE` y `DELETE` en `security_event` y en `run_state_transition`
- [ ] T016 [US2] Implementar `TraceWriter` (cola acotada, lotes 250 ms/500 eventos, críticos síncronos con `Ack`) en `src/backend/main/` y journal NDJSON
- [ ] T017 [US2] Integrar el `Ack` con el protocolo main⇄engine de la feature 001 (`CriticalTraceEvent` / `Ack` / timeout 10 s)

---

## Fase 5: Historia 3 — Reporte final (P1)

### Pruebas
- [ ] T018 [P] [US3] Test: el reporte contiene las 15 secciones en orden, `tests/unit/application/reporting/BuildReport.test.ts`
- [ ] T019 [P] [US3] Test de «canarios»: sin secretos ni datos de fila en reporte HTML/PDF/JSON/CSV (AC-F10-*)
- [ ] T020 [P] [US3] Test: «Verificar reporte» detecta la alteración de 1 byte

### Implementación
- [ ] T021 [US3] `BuildReport` y modelo `RunReport` en `src/backend/application/use-cases/reporting/BuildReport.ts`
- [ ] T022 [P] [US3] Renderizador HTML autocontenido (CSS y gráficos SVG en línea) en `src/backend/infrastructure/report/` (adaptador del puerto `ReportRenderer` de `src/backend/application/ports/`, NC-001.9; `report` figura en la lista de infraestructura que `engine-host` no puede importar, NC-001.8)
- [ ] T023 [P] [US3] Exportar el modelo del reporte (JSON versionado, redactado) para el maquetador PDF en Rust (feature 012, FR-015) y test *golden* HTML vs PDF
- [ ] T024 [P] [US3] Renderizadores JSON (`reportSchemaVersion`) y CSV (UTF-8 con BOM)
- [ ] T025 [US3] `ExportReport`, `VerifyReportSignature` y registro en `report` (SHA-256 + HMAC con la clave por instalación, NC-008.6; depende de 008 T026)
- [ ] T026 [US3] Formato `es-AR` (`formatBytes`, `formatDuration`) como utilidades únicas compartidas

---

## Fase 6: Historia 4 — Resultados e Historial (P2)

- [ ] T027 [P] [US4] E2E del Historial (filtros, detalle, clonar plan) en `tests/e2e/history.spec.ts`
- [ ] T028 [P] [US4] E2E de Resultados (semáforo, pestañas, acciones) en `tests/e2e/results.spec.ts`
- [ ] T029 [US4] Implementar `src/frontend/features/results/` y `src/frontend/features/history/` con estados vacío/carga/error (usa los componentes base de 010 Fases 1–2, Etapa 1); las pestañas usan `dbm-tabs` (010 FR-013, depende de 010 T019)
- [ ] T030 [US4] Definir **solo los canales** IPC de las acciones de §11.9 (`results:revalidate`, `results:rerunFailedTables`, `results:dropOldTables`, `results:listRejects`, `results:regenerateReport` y `trace:rotate`, ya incorporados en `spec.md` por NC-002.9) en `src/backend/shared/contracts/ipc.ts`. Los casos de uso son de 007 T044 y 008 T028; el de `results:regenerateReport`, de T038. Depende de 001 T059 (`OperationAuthorizer`), que esos casos de uso llaman al escribir o borrar. **Salida**: el test «no sobra ni falta ningún canal» de 012 T004 pasa con estos seis (ajustado 2026-12-29, segundo Analyze, ER-45)
- [ ] T031 [US4] Implementar `diagnostics:export` y su test de ausencia de secretos

---

## Fase 7: Historia 5 — Detalle, retención y TraceStore externo (P3)

- [ ] T032 [P] [US5] Tests de niveles `standard|detailed|forensic` y de retención/purga auditada
- [ ] T033 [US5] Implementar niveles de detalle y purga con registro en `security_event`
- [ ] T034 [US5] Implementar «Rotar archivo de trazas» con continuidad de la cadena HMAC (clave por instalación, NC-008.6; depende de 008 T026)
- [ ] T035 [US5] *(Etapa 10)* Adaptador `src/backend/infrastructure/trace-store/sql-generic/` (TraceStore externo) usando `DdlDialect` de los plugins, con una cadena HMAC por escritor y ancla periódica de Merkle (NC-002.10, ya resuelta en `spec.md`). **Depende de la feature 004** (contrato `DialectPlugin` y `DdlDialect`; Etapa 3). **Salida**: el test de contrato de `TraceStore` (T006) pasa también contra este adaptador sobre PostgreSQL y SQLite

## Segundo Analyze (2026-12-29)

- [ ] T037 [US2] *(Etapa 2; ER-23, ER-47)* Tests primero e implementación del escritor y el verificador de `security_event` encadenado con HMAC (FR-004) y de las acciones auditadas de §10.8 (FR-010), cada una con su código en `security_action`: puerto en `src/backend/application/ports/`, implementación en `src/backend/infrastructure/trace-store/sqlite/`, con `core` como único escritor (FR-005). Entrega el escritor; cada caso de uso lo llama desde su tarea. Reemplaza el doble de registro de 001 T059 y el de 003 T012. Depende de T002, T004, T005, T015, 008 T026 y 001 T059; hace pasar T013. **Salida**: test de tabla con una fila por acción de §10.8, encadenada y verificable; alterar una fila hace fallar la verificación.
- [ ] T038 [US3] *(Etapa 2; NC-002.11)* Tests primero e implementación de «reporte no generado» y de la regeneración (caso de uso `RegenerateReport`, `src/backend/application/use-cases/reporting/`): si el reporte falla, el resultado pide terminar el Run en `completed_with_warnings` con esa advertencia; regenerar lo arma solo desde el TraceStore, lo registra en `report` y no cambia el estado del Run. La fase `finalization` que lo invoca es de 007 T042 (Etapa 4); acá se prueba con un doble. La acción entra por el canal `results:regenerateReport` (NC-002.9, definido en T030). Depende de T021, T025 y T030. **Salida**: test con un renderizador que falla (advertencia) y que la segunda ejecución genera y registra el reporte.

## Reauditoría 2026-12-19 (NC-002.12)

- [ ] T036 [P] *(Etapa 4, porque el ledger nace ahí)* Test primero: el catálogo y la constante de dominio de `batch.commit_state` incluyen `partial` (el CHECK ya lo trae T002), y la limpieza del ledger borra las filas de `_dbm_batch_ledger` de los Runs fuera de retención y la tabla cuando queda vacía (NC-007.16). Nunca borra filas de un Run no terminal, en `manual_intervention_required` o con lotes inciertos, aunque esté fuera de retención, y un `DROP` del ledger cortado se repite solo si la tabla está vacía. La invoca el caso de uso `dropOldTables` de 007 T044 (Etapa 5). Depende de T002 y 007 T028. **Salida**: tests en verde, incluidos los que no borran filas de Runs dentro de retención, no terminales, en `manual_intervention_required` o con lotes inciertos.

---

## Dependencias y orden de ejecución

- Fase 1 → Fase 2 → US1 → US2 (puede solaparse) → US3 → US4 → US5.
- US3 y US4 necesitan datos reales de Runs: se prueban con fixtures hasta que exista la feature 007.
- NC-002.3 resuelta (columnas de `batch`, obligatorias en todos los niveles): aplicarla **antes** de implementar la recuperación de commits inciertos (007).
- T037 va después de 008 T026, con T013 y T015. T033 registra la purga con el escritor de T037. T038 va después de T021 y T025.

## Estrategia de implementación

Etapa 2 de `documentation/ROADMAP.md` (T036 en la 4, T035 en la 10), sin recorte de alcance. 008 T026 (claves HMAC) va antes de T013, T025, T034 y T037. Orden interno: Fases 1–3 (TraceStore + reconstrucción), luego endurecer (US2), reportar (US3) y exponer en UI (US4).
