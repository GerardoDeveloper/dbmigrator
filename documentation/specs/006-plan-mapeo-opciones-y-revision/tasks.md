---
description: "Lista de tareas de la feature 006 — Plan, mapeo, opciones y revisión"
---

# Tareas: Plan, mapeo, opciones y revisión

**Prerrequisitos**: 003, 004. **Origen**: Fases 6–9 y 12 de §18. Pruebas primero.
**Rutas**: según §5; lo que no figura en §5 está marcado «(propuesto)». Etapa 4 de `documentation/ROADMAP.md`.

## Fase 1: Preparación
- [ ] T001 [P] NC-006.1 (modelo de filtro), NC-006.3 (campos de opciones), NC-006.4, NC-006.2 y 006.5 (resueltas): ya incorporadas en `spec.md`; sin trabajo propio. Se prueban en T005 (006.1), T010 (006.3), T012 (006.4, hash) y T011 (006.5, presets); se conserva el ID para trazabilidad
- [ ] T002 [P] Esquemas Zod `MigrationOptions`/`MigrationPlan` en `src/backend/shared/contracts/`

**Salida**: FR-004 (esquemas con valores seguros por defecto) compilan con TSDoc; base de SC-003.

## Fase 2: Fundacional
- [ ] T003 Entidades de dominio `MigrationPlan`, `PlanVersion`, hash canónico en `src/backend/domain/plan/`
- [ ] T004 Canales IPC `plan:validate`, `plan:preview`, `plan:export/import`, `plan:measureSpeed` y `presets:*` en `src/backend/shared/contracts/ipc.ts` (§12.1; hash de confirmación: NC-006.4)

**Salida**: el test «no sobra ni falta ningún canal» de 012 T004 pasa con los canales nuevos; base de SC-002.

## Fase 3: Historia 1 — Selección y filtros (P1)
- [ ] T005 [P] [US1] Corpus de ataques del validador de filtros (AST y SQL libre) en `tests/unit/`
- [ ] T006 [US1] Implementar la validación de filtros (propuesto: `ValidateFilter`) y conteo (`schema:countRows`) / `EXPLAIN` (`schema:explainChunkQuery`) vía plugin en `src/backend/application/use-cases/planning/`
- [ ] T007 [US1] Pantalla de selección en `src/frontend/features/object-selection/` (usa los componentes base de 010 Fases 1–2, Etapa 1)

**Salida**: SC-001 (filtro SQL libre peligroso rechazado en el 100 % del corpus); FR-001 y FR-002.

## Fase 4: Historia 2 — Mapeo editable (P1)
- [ ] T008 [P] [US2] E2E: continuar bloqueado sin reconocer `LOSSY`
- [ ] T009 [US2] Pantalla de mapeo con validación de colisiones en `src/frontend/features/mapping/` (usa los componentes base de 010 Fases 1–2, Etapa 1); la pestaña «DDL» usa `dbm-tabs` (010 FR-013, depende de 010 T019)

**Salida**: FR-003 (mapeo editable, colisiones y reconocimiento de pérdidas).

## Fase 5: Historia 3 — Opciones (P1)
- [ ] T010 [P] [US3] Test 1:1 catálogo §11.12 ↔ `MigrationOptions`
- [ ] T011 [US3] Pantalla de opciones con modo básico/avanzado y presets (NC-006.5) (usa los componentes base de 010 Fases 1–2, Etapa 1)

**Salida**: SC-003 (cada opción de §11.12 tiene su campo, T010) y FR-004.

## Fase 6: Historia 4 — Revisión y vista previa (P1)
- [ ] T012 [P] [US4] Test: cambio en el plan invalida la vista previa (hash)
- [ ] T013 [US4] `PreviewPlan` (DDL por tabla, estimaciones), `ConfirmPlan` (hash SHA-256 y auditoría) y pantalla de Revisión (§11.7); exportar/importar JSON versionado

**Salida**: SC-002 (`PLAN_CHANGED` ante un cambio entre la vista previa y `run:start`), FR-005, FR-006 y SC-004 (E2E del wizard, pasos 2–5).

## Fase 7: Historia 6 — Objetos programáticos (P2)
- [ ] T014 [US6] Descubrir y clasificar objetos programáticos con `SchemaObjectStatus` (6 valores), exportar su DDL y reflejar el estado en plan y reporte (coordinar NC-002.6, NC-006.6)

**Salida**: FR-008 (objetos clasificados, DDL exportado y estado visible en plan y reporte).

## Fase 8: Historia 5 — Centro de configuración (P3)
- [ ] T015 [US5] Implementar Centro de configuración con auditoría de cambios. **Salida**: test unitario que cambia cada ajuste de §11.12 (incluidos los de plugins), comprueba la validación Zod y verifica una fila en `security_event` por cambio; E2E que abre el centro, edita un ajuste inválido y ve el error (usa los componentes base de 010 Fases 1–2, Etapa 1)

**Salida**: FR-007 (ajustes con validación y auditoría).

## Pulido
- [ ] T016 Validar `quickstart.md`; registrar la salida de `make verify` en `documentation/PROGRESS.md`

**Salida**: SC-001 a SC-004 en verde y la salida real de `make verify` registrada.

## Brechas N2 (ANALISIS-DE-BRECHAS)

- [ ] T017 [P] Vista del mapa de dependencias en Revisión (lista y grafo navegable por teclado) y sección en el reporte (FR-010). **Salida**: E2E de teclado sobre el grafo y test de que el aviso de SQL dinámico siempre aparece (FR-010).

## Reauditoría 2026-12-19 (NC-006.7, NC-006.8)

- [ ] T018 [P] Tests primero y luego esquema Zod: `autoResume` y `respectMaintenanceWindows` se ignoran para `commit_uncertain`, `recovery_required` y `manual_intervention_required` (NC-006.7); `TypeMapping` lleva `roundingMode` (por defecto `HALF_AWAY_FROM_ZERO`) y toda baja de escala o precisión se marca `LOSSY` y exige el reconocimiento en la Revisión.
- [ ] T019 [US4] Mostrar el modo del destino en el paso de mapeo y en la Revisión (NC-006.8): tablas emparejadas «solo datos», lista de fases salteadas, validación aplicable y marca `[DESTRUCTIVA]` según NC-007.13. Depende de 019 (selección de destino existente). **Salida**: E2E de la Revisión con `targetMode: existing`.

## Dependencias
US1 → US2 → US3 → US4; US6 después de US2; US5 independiente.
