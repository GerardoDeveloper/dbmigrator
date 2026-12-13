---
description: "Lista de tareas de la feature 006 — Plan, mapeo, opciones y revisión"
---

# Tareas: Plan, mapeo, opciones y revisión

**Prerrequisitos**: 003, 004. **Origen**: Fases 6–9 y 12 de §18. Pruebas primero.
**Rutas**: según §5; lo que no figura en §5 está marcado «(propuesto)».
**Rutas**: según §5; lo que no figura en §5 está marcado «(propuesto)».

## Fase 1: Preparación
- [ ] T001 [P] Aplicar NC-006.1 (modelo de filtro), NC-006.3 (campos de opciones), NC-006.4, NC-006.2 y 006.5 (resueltas)
- [ ] T002 [P] Esquemas Zod `MigrationOptions`/`MigrationPlan` en `src/shared/contracts/`

## Fase 2: Fundacional
- [ ] T003 Entidades de dominio `MigrationPlan`, `PlanVersion`, hash canónico en `src/domain/plan/`
- [ ] T004 Canales IPC `plan:validate`, `plan:preview`, `plan:export/import`, `plan:measureSpeed` y `presets:*` en `src/shared/contracts/ipc.ts` (§12.1; hash de confirmación: NC-006.4)

## Fase 3: Historia 1 — Selección y filtros (P1) 🎯 MVP
- [ ] T005 [P] [US1] Corpus de ataques del validador de filtros (AST y SQL libre) en `tests/unit/`
- [ ] T006 [US1] Implementar la validación de filtros (propuesto: `ValidateFilter`) y conteo (`schema:countRows`) / `EXPLAIN` (`schema:explainChunkQuery`) vía plugin en `src/application/use-cases/planning/`
- [ ] T007 [US1] Pantalla de selección en `src/renderer/features/object-selection/`

## Fase 4: Historia 2 — Mapeo editable (P1)
- [ ] T008 [P] [US2] E2E: continuar bloqueado sin reconocer `LOSSY`
- [ ] T009 [US2] Pantalla de mapeo con validación de colisiones en `src/renderer/features/mapping/`

## Fase 5: Historia 3 — Opciones (P1)
- [ ] T010 [P] [US3] Test 1:1 catálogo §11.12 ↔ `MigrationOptions`
- [ ] T011 [US3] Pantalla de opciones con modo básico/avanzado y presets (NC-006.5)

## Fase 6: Historia 4 — Revisión y vista previa (P1)
- [ ] T012 [P] [US4] Test: cambio en el plan invalida la vista previa (hash)
- [ ] T013 [US4] `PreviewPlan` (DDL por tabla, estimaciones), `ConfirmPlan` (hash SHA-256 y auditoría) y pantalla de Revisión (§11.7); exportar/importar JSON versionado

## Fase 7: Historia 6 — Objetos programáticos (P2)
- [ ] T014 [US6] Descubrir y clasificar objetos programáticos con `SchemaObjectStatus` (6 valores), exportar su DDL y reflejar el estado en plan y reporte (coordinar NC-002.6, NC-006.6)

## Fase 8: Historia 5 — Centro de configuración (P3)
- [ ] T015 [US5] Implementar Centro de configuración con auditoría de cambios

## Pulido
- [ ] T016 Validar `quickstart.md`; registrar la salida de `make verify` en `docs/PROGRESS.md`

## Brechas N2 (ANALISIS-DE-BRECHAS)

- [ ] T017 [P] Vista del mapa de dependencias en Revisión (lista y grafo navegable por teclado) y sección en el reporte (FR-010).

## Dependencias
US1 → US2 → US3 → US4; US6 después de US2; US5 independiente.
