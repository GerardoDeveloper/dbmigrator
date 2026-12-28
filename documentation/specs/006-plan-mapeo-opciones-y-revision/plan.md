# Plan de implementación: Plan, mapeo, opciones y revisión

**Rama**: `006-plan-mapeo-opciones-y-revision` | **Fecha**: 2026-12-12 | **Spec**: [spec.md](spec.md)
**Depende de**: 003, 004

## Resumen

Implementar los casos de uso de planificación de §5 (`IntrospectSchema`, `SuggestMapping`, `ValidatePlan`, `PreviewPlan`, `ConfirmPlan`) y el validador de filtros, junto con los pasos 2–5 del wizard (selección, mapeo, opciones, revisión) y el Centro de configuración.

## Contexto técnico

**Dependencias**: `node-sql-parser` (solo SQL libre avanzado; ver NC-006.1), Zod, Angular Reactive Forms tipados
**Pruebas**: unit del validador (corpus de ataques), property-based del plan, E2E del wizard, test 1:1 de opciones↔UI
**Restricciones**: el filtro nunca se interpola sin validación; el plan es inmutable y con hash

## Verificación de la constitución

| Principio | Estado |
|---|---|
| VI. Intención previa | ✅ hash del plan |
| X. Alcance exacto | ✅ NC-006.1 (modelo de filtro) y NC-006.3 (campos de opciones) resueltas en `spec.md` |
| XI. UX segura | ✅ |
| Constitución 1.12.1 (Arts. I a XX) | ✅ Se verifica contra la versión 1.12.1 (Analyze, AN-41) |
| XIII. Eficiencia algorítmica | ✅ Sugerir el mapeo y detectar colisiones es O(n), n = columnas y nombres (`Map`/`Set`); ordenar tablas por FK es O(t + f); validar el filtro es O(n), n = nodos; `previewHash` es O(n u O(n log n) si ordena claves), n = tablas y columnas |
| XX. Equipo (015 FR-044) | ✅ `expert-migration` (planes, validación y hash), `expert-core-ts` (IPC, ajustes, presets y borradores), `expert-frontend-angular` (pasos 2–5 y Centro de configuración) |
| II. Capas y módulos genéricos (`lib`) | ✅ El parser y el validador genérico de expresiones (AST sin conocer motores) pueden ir en `lib/`; el filtro del plan y su vínculo con el dialecto viven en `application/use-cases/planning/` |
| XVIII. Patrones de diseño (1.8.1) | ✅ El filtro es un árbol de expresiones validado (Composite; nunca se interpola); el plan inmutable se arma con Builder. Sin Strategy: no hay variantes intercambiables de un mismo algoritmo, y el código simple alcanza |
| XIX. SDD/ODD (1.8.1) | ✅ Se construye por SDD; cambiar el esquema del plan o de las opciones es cambiar un contrato y va por SDD |

## Estructura de la documentación

```text
documentation/specs/006-plan-mapeo-opciones-y-revision/
├── spec.md · plan.md · quickstart.md · tasks.md
├── data-model.md
├── contracts/migration-options.md           # §11.6
└── implementation-details/
    ├── pantallas-seleccion-mapeo-opciones-revision.md   # §11.3–11.5, 11.7
    ├── centro-de-configuracion.md                       # §11.11, 11.12
    ├── filtros-y-objetos-programaticos.md               # §9.12, 9.13, 10.6
    └── ux-pasos-2-a-5.md                                # §27.5 pasos 2–5
```

## Estructura del código fuente

```text
src/backend/application/use-cases/planning/   # IntrospectSchema, SuggestMapping, ValidatePlan, PreviewPlan, ConfirmPlan (§5); validador de filtros (propuesto)
src/backend/domain/plan/                       # MigrationPlan, MigrationOptions, FilterExpression
src/backend/domain/schema/                     # modelo de esquema y SchemaObjectStatus
src/frontend/features/{object-selection,mapping,options,review,settings}/   # (§5)
```
