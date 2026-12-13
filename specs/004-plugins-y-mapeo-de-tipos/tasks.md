---
description: "Lista de tareas de la feature 004 — Plugins y mapeo de tipos"
---

# Tareas: Plugins de dialecto y mapeo de tipos

**Prerrequisitos**: 001, 003. **Origen**: Fases 3, 4, 5 y 14 de §18. Pruebas primero.
**Rutas**: según §5; lo que no figura en §5 está marcado «(propuesto)».

## Fase 1: Preparación
- [ ] T001 [P] Aplicar NC-004.1, 004.2 y 004.8 (resueltas) y fijar la interfaz `DialectPlugin` y `DialectManifest` en `src/application/ports/dialect/`
- [ ] T002 [P] Crear `src/plugins/registry.ts`, `src/plugins/_template` y un plugin falso en `tests/fixtures/FakeDialectPlugin.ts` (propuesto)

## Fase 2: Fundacional
- [ ] T003 Modelo de tipos canónicos y `CanonicalValue` en `src/domain/types/` (NC-004.3 resuelta)
- [ ] T004 Suite compartida de contract tests en `tests/contract/`

## Fase 3: Historia 1 — Contrato y registro (P1) 🎯 MVP
- [ ] T005 [P] [US1] Test: plugin falso pasa la suite; conformidad de `capabilities`
- [ ] T006 [P] [US1] Check: ningún nombre de motor ni driver fuera de `src/plugins`
- [ ] T007 [US1] Implementar plugin SQLite en `src/plugins/sqlite/` (lectura keyset, escritura por lote, introspección)
- [ ] T008 [US1] Implementar plugin PostgreSQL en `src/plugins/postgres/`

## Fase 4: Historia 2 — Mapeo con fidelidad (P1)
- [ ] T009 [P] [US2] Property-based: ida y vuelta canónica sin pérdida en tipos `EXACT`
- [ ] T010 [P] [US2] Tests de `LOSSY`/`UNSUPPORTED` y reconocimiento explícito
- [ ] T011 [US2] Implementar mapeo y matriz de §8.2 (nanosegundos, NC-004.4)

## Fase 5: Historia 3 — Conectores restantes (P2)
- [ ] T012 [P] [US3] Plugin MySQL/MariaDB en `src/plugins/mysql/` (ubicación de MariaDB: NC-004.9)
- [ ] T013 [P] [US3] Plugin SQL Server en `src/plugins/mssql/` (base; compatibilidad 2008 en feature 005)
- [ ] T014 [P] [US3] Plugin Oracle (`oracledb` modo Thin; ver licencias/imagen de pruebas)
- [ ] T015 [US3] Matriz de integración por pares con Docker (aplicar NC-004.5)

## Fase 6: Historia 4 — MongoDB (P3, opcional)
- [ ] T016 [US4] Decidir alcance (NC-004.6) y, si procede, implementar `src/plugins/mongodb/` con inferencia de esquema

## Pulido
- [ ] T017 Escribir `docs/PLUGIN_GUIDE.md` y validar con un plugin de ejemplo
- [ ] T018 Validar `quickstart.md` y registrar la salida de `make verify` en `docs/PROGRESS.md`

## Brechas N1/N2 (ANALISIS-DE-BRECHAS)

- [ ] T019 [P] Puerto y *capability* `targetLock` en los plugins de PostgreSQL, SQL Server, MySQL/MariaDB, Oracle y SQLite (tabla de control) con test de contrato.
- [ ] T020 [P] Puerto `objectDependencies` para PostgreSQL, SQL Server y Oracle; test de contrato con un procedimiento que lee una tabla y escribe otra, y aviso de SQL dinámico no detectable.

## Dependencias
Fase 1 → 2 → US1 → US2 → US3 → US4. El mapeo de objetos programáticos (§9.13) se coordina con la feature 006.
