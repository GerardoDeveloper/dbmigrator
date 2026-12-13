---
description: "Lista de tareas de la feature 002 — Trazabilidad y reportes"
---

# Tareas: Trazabilidad completa y reportes

**Entrada**: `specs/002-trazabilidad-y-reportes/`
**Prerrequisitos**: feature 001 (Fases 1–2 de preparación y fundacional); plan.md, spec.md
**Origen**: Fase 2 (TraceStore, App DB, configuración, IPC), parte de la Fase 10 (reporte, Resultados) y Fase 11 (Historial)
**Formato**: `- [ ] T### [P?] [US#] Descripción con ruta`

## Fase 1: Preparación

- [ ] T001 [P] Definir el puerto `TraceStore` con TSDoc en `src/application/ports/TraceStore.ts` y `InMemoryTraceStore` (fake) para tests
- [ ] T002 [P] Aplicar NC-002.1, 002.2, 002.5, 002.6 y 002.7 (resueltas) y crear las migraciones SQL en `src/infrastructure/trace-store/sqlite/migrations/001_init.sql` a partir de §23.3

## Fase 2: Fundacional

- [ ] T003 Sembrar catálogos desde constantes de código (`RUN_STATUSES` y demás) y test de coincidencia en `tests/unit/infrastructure/trace-store/catalog-seed.test.ts` *(depende de NC-002.4)*
- [ ] T004 [P] Implementar HMAC/SHA-256 en `src/infrastructure/crypto/` con tests de vectores conocidos
- [ ] T005 Implementar el adaptador SQLite (WAL, `foreign_keys=ON`) en `src/infrastructure/trace-store/sqlite/`

**Checkpoint**: se puede escribir y leer trazas.

---

## Fase 3: Historia 1 — Reconstruir una migración desde las trazas (P1) 🎯 MVP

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
- [ ] T013 [P] [US2] Test: cadena HMAC verificable y detección de alteración (AC-F2-2)
- [ ] T014 [P] [US2] Test de caos: `trace.db` no disponible → journal → reimportación (AC-F2-3)

### Implementación
- [ ] T015 [US2] Triggers *append-only* en la migración SQL
- [ ] T016 [US2] Implementar `TraceWriter` (cola acotada, lotes 250 ms/500 eventos, críticos síncronos con `Ack`) en `src/main/` y journal NDJSON
- [ ] T017 [US2] Integrar el `Ack` con el protocolo main⇄engine de la feature 001 (`CriticalTraceEvent` / `Ack` / timeout 10 s)

---

## Fase 5: Historia 3 — Reporte final (P1)

### Pruebas
- [ ] T018 [P] [US3] Test: el reporte contiene las 15 secciones en orden, `tests/unit/application/reporting/BuildReport.test.ts`
- [ ] T019 [P] [US3] Test de «canarios»: sin secretos ni datos de fila en reporte HTML/PDF/JSON/CSV (AC-F10-*)
- [ ] T020 [P] [US3] Test: «Verificar reporte» detecta la alteración de 1 byte

### Implementación
- [ ] T021 [US3] `BuildReport` y modelo `RunReport` en `src/application/use-cases/reporting/BuildReport.ts`
- [ ] T022 [P] [US3] Renderizador HTML autocontenido (CSS y gráficos SVG en línea) en `src/infrastructure/` *(ubicación por confirmar)*
- [ ] T023 [P] [US3] Exportar el modelo del reporte (JSON versionado, redactado) para el maquetador PDF en Rust (feature 012, FR-015) y test *golden* HTML vs PDF
- [ ] T024 [P] [US3] Renderizadores JSON (`reportSchemaVersion`) y CSV (UTF-8 con BOM)
- [ ] T025 [US3] `ExportReport`, `VerifyReportSignature` y registro en `report` (SHA-256 + HMAC)
- [ ] T026 [US3] Formato `es-AR` (`formatBytes`, `formatDuration`) como utilidades únicas compartidas

---

## Fase 6: Historia 4 — Resultados e Historial (P2)

- [ ] T027 [P] [US4] E2E del Historial (filtros, detalle, clonar plan) en `tests/e2e/history.spec.ts`
- [ ] T028 [P] [US4] E2E de Resultados (semáforo, pestañas, acciones) en `tests/e2e/results.spec.ts`
- [ ] T029 [US4] Implementar `src/renderer/features/results/` y `src/renderer/features/history/` con estados vacío/carga/error
- [ ] T030 [US4] Definir canales IPC de las acciones de §11.9 (aplicar NC-002.9) en `src/shared/contracts/ipc.ts`
- [ ] T031 [US4] Implementar `diagnostics:export` y su test de ausencia de secretos

---

## Fase 7: Historia 5 — Detalle, retención y TraceStore externo (P3)

- [ ] T032 [P] [US5] Tests de niveles `standard|detailed|forensic` y de retención/purga auditada
- [ ] T033 [US5] Implementar niveles de detalle y purga con registro en `security_event`
- [ ] T034 [US5] Implementar «Rotar archivo de trazas» con continuidad de la cadena HMAC
- [ ] T035 [US5] Adaptador `src/infrastructure/trace-store/sql-generic/` usando `DdlDialect` de los plugins *(depende de feature 004; resolver NC-002.10)*

---

## Dependencias y orden de ejecución

- Fase 1 → Fase 2 → US1 → US2 (puede solaparse) → US3 → US4 → US5.
- US3 y US4 necesitan datos reales de Runs: se prueban con fixtures hasta que exista la feature 007.
- NC-002.3 resuelta (columnas de `batch`, obligatorias en todos los niveles): aplicarla **antes** de implementar la recuperación de commits inciertos (007).

## Estrategia de implementación

MVP = Fases 1–3 (TraceStore + reconstrucción). Luego endurecer (US2), reportar (US3) y exponer en UI (US4).
