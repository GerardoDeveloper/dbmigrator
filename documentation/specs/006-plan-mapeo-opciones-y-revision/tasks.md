---
description: "Lista de tareas de la feature 006 — Plan, mapeo, opciones y revisión"
---

# Tareas: Plan, mapeo, opciones y revisión

**Prerrequisitos**: 003, 004. **Origen**: Fases 6–9 y 12 de §18. Pruebas primero.
**Rutas**: según §5; lo que no figura en §5 está marcado «(propuesto)». Etapa 4 de `documentation/ROADMAP.md` (incluye T022), salvo T019 (Etapa 12, con la 019).

## Fase 1: Preparación
- [ ] T001 [P] NC-006.1 (modelo de filtro), NC-006.3 (campos de opciones), NC-006.4, NC-006.2 y 006.5 (resueltas): ya incorporadas en `spec.md`; sin trabajo propio. Se prueban en T005 (006.1), T010 (006.3), T012 (006.4, hash) y T011 (006.5, presets); se conserva el ID para trazabilidad
- [ ] T002 [P] Esquemas Zod `MigrationOptions`/`MigrationPlan` en `src/backend/shared/contracts/`
  - Campos con restricciones (`contracts/migration-options.md` y §6.2, que son la fuente de `data-model.md`): `batchTargetBytes` 256 KiB–256 MiB y menor que `chunkTargetBytes`; `batchMaxRows` 100–100.000; `chunkTargetBytes` 8 MiB–2 GiB; `chunkMaxRows` 10.000–50.000.000; `parallelTables` 1–16; `parallelChunksPerTable` 1–32; `memoryBudgetMb` 128–32.768; `lobInlineThresholdBytes` 1 KiB–64 MiB; `retry.maxAttempts` 0–20 y `maxDelayMs` ≥ `baseDelayMs`; `onRowError`, `consistency.mode`, `transactionScope`, `identifierCase`, `trace.detail` y `TableStrategy` enumerados; `integrity.levels` incluye `L1`; `sampleRowsPerTable` 0–100.000; `maxConnectionsPerEndpoint` 1–64; `probeIntervalSeconds` 1–60; `maxActiveSessionsRatio` 0,1–1; `maintenanceWindows` con `HH:MM`, zona IANA válida y `start ≠ end`; `MigrationPlan.name` 1–200, `tables` y `columns` con al menos un elemento. Se suman `autoResume` y `respectMaintenanceWindows` (NC-006.3), `roundingMode` (NC-006.7) y `targetMode`, que acá solo acepta `derived`: 019 T019 habilita `existing` y sube la versión del esquema (NC-006.8; segundo Analyze, ER-40). `autoResume.maxAttempts` 1–10 (por defecto 3) y `autoResume.backoffSeconds` 1–300 (por defecto 5) (NC-006.3). Sin `captureBeforeImages` (007 NC-007.25)

**Salida**: FR-004 (esquemas con valores seguros por defecto) compilan con TSDoc; base de SC-003.

## Fase 2: Fundacional
- [ ] T003 Entidades de dominio `MigrationPlan`, `PlanVersion`, hash canónico en `src/backend/domain/plan/` (contenido del hash: NC-006.10)
  - Campos con restricciones (`data-model.md`; tabla `plan_version` de 002): `PlanVersion` inmutable, única por (`plan_id`, `version`) y con `content_sha256` obligatorio
- [ ] T004 Canales IPC `plan:validate`, `plan:preview`, `plan:confirm`, `plan:export/import`, `plan:measureSpeed` y `presets:*` en `src/backend/shared/contracts/ipc.ts` (§12.1; hash de confirmación: NC-006.4)
- [ ] T020 *(Etapa 4)* Tests primero y casos de uso `IntrospectSchema`, `SuggestMapping` y `ValidatePlan` en `src/backend/application/use-cases/planning/`, con sus canales de §12.1 (Analyze, AN-34). Depende de T002, T003, T004 y de los plugins de la feature 004. **Salida**: test que introspecciona un origen de prueba, sugiere el mapeo y valida un plan correcto y uno inválido por cada regla cruzada

- [ ] T022 [US3] *(Etapa 4; segundo Analyze, ER-20)* Tests primero y después el catálogo de ajustes de §11.12 (sin `captureBeforeImages`), el esquema Zod `AppSettings` en `src/backend/shared/contracts/` y la resolución de las opciones efectivas (valores por defecto, `AppSettings`, ajustes del plugin y opciones del plan) en `src/backend/application/` (propuesto). Los ajustes globales no entran en el plan ni en su hash. Depende de T002, 001 T042 y los plugins de la feature 004 (NC-004.2). **Salida**: test de tabla de la precedencia de cada nivel y de que un ajuste global inválido se marca y no se aplica.

**Salida**: el test «no sobra ni falta ningún canal» de 012 T004 pasa con los canales nuevos; base de SC-002.

## Fase 3: Historia 1 — Selección y filtros (P1)
- [ ] T005 [P] [US1] Corpus de ataques del validador de filtros (AST y SQL libre) en `tests/unit/`, con subconsultas que se rechazan siempre (NC-006.9)
- [ ] T006 [US1] Implementar la validación de filtros (propuesto: `ValidateFilter`, sin excepción para subconsultas, NC-006.9) y conteo (`schema:countRows`) / `EXPLAIN` como control de costo (`schema:explainChunkQuery`) vía plugin en `src/backend/application/use-cases/planning/`
- [ ] T007 [US1] Pantalla de selección en `src/frontend/features/object-selection/` (usa los componentes base de 010 Fases 1–2, Etapa 1)

**Salida**: SC-001 (filtro SQL libre peligroso rechazado en el 100 % del corpus); FR-001 y FR-002.

## Fase 4: Historia 2 — Mapeo editable (P1)
- [ ] T008 [P] [US2] E2E: continuar bloqueado sin reconocer `LOSSY`
- [ ] T009 [US2] Pantalla de mapeo con validación de colisiones en `src/frontend/features/mapping/` (usa los componentes base de 010 Fases 1–2, Etapa 1); la pestaña «DDL» usa `dbm-tabs` (010 FR-013, depende de 010 T019)

**Salida**: FR-003 (mapeo editable, colisiones y reconocimiento de pérdidas).

## Fase 5: Historia 3 — Opciones (P1)
- [ ] T010 [P] [US3] Test en los dos sentidos: cada opción del catálogo §11.12 (sin `captureBeforeImages`, 007 NC-007.25) tiene su campo en `MigrationOptions`, `AppSettings` o el esquema del plugin, y cada campo su opción; los ajustes globales no entran en el plan ni en su hash. Depende de T022
- [ ] T011 [US3] Pantalla de opciones con modo básico/avanzado y presets (NC-006.5); esta tarea es dueña de la tabla `preset` de la App DB (el mecanismo de migraciones es de 001 T042) (usa los componentes base de 010 Fases 1–2, Etapa 1)

**Salida**: SC-003 (correspondencia en los dos sentidos, T010) y FR-004.

## Fase 6: Historia 4 — Revisión y vista previa (P1)
- [ ] T012 [P] [US4] Test: cambio en el plan invalida la vista previa (hash); un cambio en cada elemento de NC-006.10 (incluidos `mode` y las transformaciones) cambia `previewHash` y un cambio de nombre de perfil, servidor, fecha o estimación no (`targetMode` y la huella del destino se prueban cuando 019 T019 habilite `existing`). Además, cambiar motor, host, puerto, base o entorno del origen o del destino invalida el `confirmationId` con `source_identity_changed` o `target_identity_changed`, sin cambiar `previewHash` cuando solo cambió el servidor (NC-006.4; segundo Analyze, ER-03, ER-39)
- [ ] T013 [US4] `PreviewPlan` (DDL por tabla, estimaciones), `ConfirmPlan` (hash SHA-256, identidad de origen y destino atada al `confirmationId` y su comparación, que usan `run:start` y `run:resume` de 007 T049 (NC-006.4), y auditoría; esta tarea es su dueña y 003 T016 solo aporta la confirmación tipada) y pantalla de Revisión (§11.7), que con `upsert` avisa si la tabla tiene una FK entrante `ON UPDATE CASCADE`, `SET NULL` o `SET DEFAULT` sobre una columna que no es la clave (007 NC-007.28 (6); ajustado 2026-12-29, tercer Analyze, TA-01); exportar/importar JSON versionado. Depende de T022 y 001 T059 (`OperationAuthorizer`)

**Salida**: SC-002 (`PLAN_CHANGED` ante un cambio entre la vista previa y `run:start`), FR-005, FR-006 y SC-004 (E2E del wizard, pasos 2–5).

## Fase 7: Historia 6 — Objetos programáticos (P2)
- [ ] T014 [US6] Descubrir y clasificar objetos programáticos con `SchemaObjectStatus` (6 valores), exportar su DDL y reflejar el estado en plan y reporte (coordinar NC-002.6, NC-006.6)

**Salida**: FR-008 (objetos clasificados, DDL exportado y estado visible en plan y reporte).

## Borradores (Analyze, AN-48)
- [ ] T021 *(Etapa 4)* Tests primero e implementación de `DraftRepository` (puerto en `application/ports`, implementación en `src/backend/infrastructure/app-db/`), canales `drafts:*`, autoguardado por paso del wizard y reapertura (001 FR-017). Usa la tabla `drafts` de 001 T042; 010 T010 y T011 muestran los borradores. Depende de T002 y 001 T042. **Salida**: E2E que cierra la app a mitad del wizard y reabre el borrador con lo tipeado, sin contraseñas; un borrador dañado queda marcado, no se descarta en silencio

## Fase 8: Historia 5 — Centro de configuración (P3)
- [ ] T015 [US5] Implementar la pantalla del Centro de configuración con auditoría de cambios y los ajustes en vivo (estos, con 007; agrega el mensaje `UpdateLiveSettings` a `src/backend/engine-host/protocol.ts`, ajustado 2026-12-31, contratos de 001), sobre el catálogo, `AppSettings` y la resolución de T022 (Analyze, AN-34, AN-47; segundo Analyze, ER-20). Depende de T022. **Salida**: test unitario que cambia cada ajuste de §11.12 (incluidos los de plugins), comprueba la validación Zod y verifica una fila en `security_event` por cambio; E2E que abre el centro, edita un ajuste inválido y ve el error (usa los componentes base de 010 Fases 1–2, Etapa 1)

**Salida**: FR-007 (ajustes con validación y auditoría).

## Pulido
- [ ] T016 Validar `quickstart.md`; registrar la salida de `make verify` en `documentation/PROGRESS.md`

**Salida**: SC-001 a SC-004 en verde y la salida real de `make verify` registrada.

## Brechas N2 (ANALISIS-DE-BRECHAS)

- [ ] T017 [P] Vista del mapa de dependencias en Revisión (lista y grafo navegable por teclado) y subsección de «Objetos no migrados» en el reporte (§24.2 punto 13; FR-010). **Salida**: E2E de teclado sobre el grafo y test de que el aviso de SQL dinámico siempre aparece (FR-010).

## Reauditoría 2026-12-19 (NC-006.7, NC-006.8)

- [ ] T018 [P] Tests primero y luego esquema Zod: `autoResume` y `respectMaintenanceWindows` se ignoran para `commit_uncertain`, `recovery_required` y `manual_intervention_required` (NC-006.7); `TypeMapping` lleva `roundingMode` (por defecto `HALF_AWAY_FROM_ZERO`) y toda baja de escala o precisión se marca `LOSSY` y exige el reconocimiento en la Revisión.
- [ ] T019 [US4] *(Etapa 12)* Mostrar el modo del destino en el paso de mapeo y en la Revisión (NC-006.8): tablas emparejadas «solo datos», lista de fases salteadas, validación aplicable y marca `[DESTRUCTIVA]` según NC-007.13. La 019 es la dueña del modo `existing`: la página de pares es de 019 T026, la integridad de 019 T020 y la revalidación de 019 T021; esta tarea solo agrega esas marcas a las pantallas de 006, sin repetir lo de 019. **Salida**: E2E de la Revisión con `targetMode: existing`.

## Dependencias
US1 → US2 → US3 → US4; US6 después de US2; US5 después de T022. T020 y T022 van en la Fase 2; T021 después de T020; T010, T013 y T015 dependen de T022; T019 espera a la 019 (Etapa 12).
