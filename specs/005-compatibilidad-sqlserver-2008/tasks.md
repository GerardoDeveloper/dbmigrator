---
description: "Lista de tareas de la feature 005 — Compatibilidad SQL Server 2008+"
---

# Tareas: Compatibilidad SQL Server 2008 en adelante

**Prerrequisitos**: 003, 004. **Origen**: §29 y AC-F4-SQL2008-*. Pruebas primero.
**Rutas**: `src/plugins/mssql/…` según §5 y §29.2; lo que no figura allí está marcado «(propuesto)».

## Fase 1: Preparación
- [ ] T001 [P] Aplicar NC-005.1 a NC-005.3 (resueltas) (NC-003.2 resuelta; 005.4 era duplicada) (infraestructura de pruebas, certificados SHA-1, ciclo de vida)
- [ ] T002 [P] Definir `SqlServerVersionInfo` y tabla de ciclo de vida actualizada (NC-005.1) en `src/plugins/mssql/version/features.ts`

## Fase 2: Historia 1 — Conexión legacy (P1) 🎯 MVP
- [ ] T003 [P] [US1] Test de integración: conexión a 2008 R2 con y sin `allowLegacyProtocols`
- [ ] T004 [US1] Implementar política TLS legacy por perfil en `src/plugins/mssql/connection/ (TLS heredado)` con `security_event`

## Fase 3: Historia 2 — SQL compatible con 2008 (P1)
- [ ] T005 [P] [US2] Test estático que rechaza funciones posteriores a 2008 en `tests/unit/` (propuesto: `plugins/mssql/sql-allowed.test.ts`)
- [ ] T006 [US2] Implementar introspección por QuerySets y lectura keyset con `TOP (@n)` en `src/plugins/mssql/introspection/` y `reader/`
- [ ] T007 [US2] Declarar `capabilities` según versión detectada

## Fase 4: Historia 3 — Consistencia (P2)
- [ ] T008 [P] [US3] Test de integración de snapshot/`SNAPSHOT` isolation y degradación con advertencia
- [ ] T009 [US3] Implementar `database_snapshot`/aislamiento según edición

## Fase 5: Historia 4 — Estado de soporte (P3)
- [ ] T010 [US4] Insignia de ciclo de vida en la UI del Paso 1

## Fase 6: Historias 5–7 — Tipos, destino SQL Server y RDS PostgreSQL
- [ ] T011 [P] [US5] Tests de round-trip y fidelidad de cada fila de §29.6, colaciones CI/AS y `TEXTSIZE`/code pages
- [ ] T012 [US5] Implementar el mapeo de §29.6 en `src/plugins/mssql/types/` (coordinar con NC-004.3)
- [ ] T013 [US6] DDL y carga como destino 2008+ (§29.7): `sp_rename` en transacción, `MERGE … HOLDLOCK`, bulk
- [ ] T014 [US7] Preflight específico de RDS PostgreSQL (§29.8) en `src/application/preflight/` y `src/plugins/postgres/`

## Pulido
- [ ] T015 Implementar la matriz de §29.9 (PR: 2017+; nightly/release: 2008–2016) y los criterios `AC-F4-SQL2008-*`
- [ ] T016 Validar `quickstart.md` y registrar la salida de `make verify` en `docs/PROGRESS.md`

## Dependencias
US1 → US2 → US3 → US5 → US6/US7; US4 (insignia) es independiente.
