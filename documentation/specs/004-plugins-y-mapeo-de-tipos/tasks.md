---
description: "Lista de tareas de la feature 004 — Plugins y mapeo de tipos"
---

# Tareas: Plugins de dialecto y mapeo de tipos

**Prerrequisitos**: 001, 003. **Origen**: Fases 3, 4, 5 y 14 de §18. Pruebas primero.
**Rutas**: según §5; lo que no figura en §5 está marcado «(propuesto)».
**Etapas** (`documentation/ROADMAP.md`): Etapa 3, salvo T013, la parte SQL Server de T019 a T022 y de T024 (a) (Etapa 4), T024 (b) (Etapa 5) y T016 (Etapa 10). El tipo `ConnectionForm` de T001 se adelanta a la Etapa 2 (lo usa 003 T010).

## Fase 1: Preparación
- [ ] T001 [P] Fijar la interfaz `DialectPlugin` y `DialectManifest` en `src/backend/application/ports/dialect/`, con los ajustes de NC-004.1, 004.2 y 004.8 (ya incorporados en `spec.md`). Define además el puerto genérico de preflight (propuesto: en `src/backend/application/ports/`), que implementan T023 y 005 T014 (segundo Analyze, ER-48). Los puertos que escriben, borran, truncan, renombran o alteran una base (acá y en T024) extienden `DatabaseMutationPort`, reciben `permit` como último parámetro de cada miembro (la forma de propiedad no cierra la bivarianza: la cierra el control `mutation-port-widened` de `check:forbidden`), y dejan las lecturas en otro puerto (ajustado 2026-12-31, ADR-0034). **Salida**: T005 (conformidad de `capabilities` y de `consistency.mode`) pasa con el plugin falso
- [ ] T002 [P] Crear `src/backend/plugins/registry.ts`, `src/backend/plugins/_template` y un plugin falso en `tests/fixtures/FakeDialectPlugin.ts` (propuesto). Suma el import del registro en `src/backend/main/composition-root.ts` y `src/backend/engine-host/composition-root.ts`, y con eso cierra 001 T015 (b) (ajustado 2026-12-31, orden de T015)

**Salida**: el contrato y el registro compilan y `depcruise` pasa; base de SC-001 y SC-004.

## Fase 2: Fundacional
- [ ] T003 Modelo de tipos canónicos y `CanonicalValue` en `src/backend/domain/types/` (NC-004.3 resuelta)
  - Campos con restricciones (`data-model.md`): `CanonicalType` es un enumerado cerrado con la lista de §8.1, sin `nchar` ni `nvarchar` (NC-004.3); `decimal(p,s)` lleva precisión y escala; `char`, `varchar`, `binary` y `varbinary` llevan largo
- [ ] T004 Suite compartida de contract tests en `tests/contract/`

**Salida**: la suite corre contra el plugin falso (SC-001) y los tipos canónicos tienen sus tests (base de SC-003).

## Fase 3: Historia 1 — Contrato y registro (P1)
- [ ] T005 [P] [US1] Test: plugin falso pasa la suite; conformidad de `capabilities`
- [ ] T006 [P] [US1] Check: ningún nombre de motor ni driver fuera de `src/backend/plugins` (los drivers Go y Java viven en `src/backend/drivers/`, fuera de esa regla)
- [ ] T007 [US1] Implementar plugin SQLite en `src/backend/plugins/sqlite/` (lectura keyset, escritura por lote, introspección)
- [ ] T008 [US1] Implementar plugin PostgreSQL en `src/backend/plugins/postgres/`

**Salida**: SC-001 (plugin falso, SQLite y PostgreSQL pasan la suite) y SC-002 (T006).

## Fase 4: Historia 2 — Mapeo con fidelidad (P1)
- [ ] T009 [P] [US2] Property-based: ida y vuelta canónica sin pérdida en tipos `EXACT`
- [ ] T010 [P] [US2] Tests de `LOSSY`/`UNSUPPORTED` y reconocimiento explícito
- [ ] T011 [US2] Implementar mapeo y matriz de §8.2 (nanosegundos, NC-004.4)
  - Campos con restricciones (`data-model.md`): `TypeMapping.fidelity` ∈ `EXACT|LOSSY|UNSUPPORTED`; `identifierCase` ∈ `preserve|lower|upper|target_convention`; largo de identificadores por motor (Oracle 30 bytes antes de 12.2 y 128 después, PostgreSQL 63, MySQL 64, SQL Server 128), con truncado más *hash* corto y advertencia

**Salida**: SC-003 para los pares de SQLite y PostgreSQL (los demás pares se suman en la Fase 5).

## Fase 5: Historia 3 — Conectores restantes (P2)
- [ ] T012 [P] [US3] Plugin MySQL/MariaDB en `src/backend/plugins/mysql/` (ubicación de MariaDB: NC-004.9)
- [ ] T013 [P] [US3] *(Etapa 4)* Plugin SQL Server en `src/backend/plugins/mssql/` con **solo** dialecto y mapeo de tipos (manifest, `ddl/`, `types/`, `errors/`); el plano de datos (conexión, TLS, lector, escritor) está en `src/backend/drivers/go/mssql` (011 T014–T017; NC-011.1) y la compatibilidad 2008 en la feature 005
- [ ] T014 [P] [US3] Plugin Oracle 12.1+ (`oracledb` modo Thin; ver licencias/imagen de pruebas); Oracle anterior a 12.1 es del sidecar Java (NC-014.3, Etapa 8)
- [ ] T015 [US3] *(Etapa 3)* Solo *contract tests* e ida y vuelta de tipos por motor, con Docker (NC-004.5 ya está en `spec.md`: se prueban el mínimo y el máximo de cada rango declarado). La migración por pares no está acá: SC-003 se cierra en las salidas de la Etapa 4 (conteo) y la 5 (L1 y L2) (ajustado 2026-12-29, segundo Analyze, ER-21). **Salida**: una fila de la matriz de `documentation/TEST_MATRIX.md` (que crea como esqueleto 001 T009 y completa 001 T052; reauditoría 2026-12-19, hallazgo 43) lista, por motor, la versión mínima y la máxima probadas. T015 deja su salida en esa fila y no crea el archivo

**Salida**: SC-001 con todos los plugins de la fase, ida y vuelta de tipos (la parte de Etapa 3 de SC-003) y SC-004 (T017).

## Puertos del plano de control (Analyze, AN-35)
- [ ] T022 [US3] *(Etapa 3; SQL Server en la Etapa 4)* Tests primero e implementación de `PermissionProbe`, `CollationInspector`, `RowCounter`, `QueryPlanInspector` y `LoadProbe` (NC-004.1) en los plugins núcleo (`src/backend/plugins/{postgres,mysql,sqlite,oracle,mssql}/`), y la matriz puerto × motor × etapa en `plan.md`. La parte de plano de datos de SQL Server (`RowCounter`) va por el driver Go (NC-004.1, NC-011.1). Depende de T001, T007, T008, T012, T014 y, para SQL Server, T013. **Salida**: la suite de `tests/contract/` pasa por cada celda, y cada celda de la matriz dice «implementado» o «Null Object» con la *capability* que lo explica.
- [ ] T023 [US3] *(Etapa 3)* Tests primero e implementación del preflight de réplica PostgreSQL (NC-004.7) en `src/backend/plugins/postgres/preflight/`, detrás del puerto genérico de preflight de T001 (ER-48). Depende de T001 y T008. **Salida**: test contra una réplica *hot standby* en Docker: `per_chunk` por defecto y `global_snapshot` bloqueado cuando los *delay* no alcanzan.
- [ ] T024 [US3] *(segundo Analyze, ER-25. Parte (a): `AtomicRenamer`, `StagingMerger`, `ProgrammableObjects` y `SnapshotManager`, Etapa 3 en PostgreSQL, MySQL/MariaDB, SQLite y Oracle, y Etapa 4 en SQL Server. Parte (b): `BackupProvider`, Etapa 5 en todos)* Tests primero e implementación por motor de esos puertos (NC-004.1) en `src/backend/plugins/<motor>/`, o su Null Object con la *capability* que lo explica, y la matriz de `plan.md`. En SQL Server, `sp_rename` y `MERGE` los implementa 005 T013, y `database_snapshot`, 005 T009 (su dueña): acá no se repiten, se registran en la matriz y pasan la suite. Depende de T001, T007, T008, T012 y T014; para SQL Server, de T013, 005 T009, 005 T013 y 011 T016. Quien usa un puerto depende de la parte que lo trae: (a) los usos de 007 en la Etapa 4; (b) los de la Etapa 5. **Salida**: la suite de `tests/contract/` pasa por cada celda de la matriz, parte por parte.

## Fase 6: Historia 4 — MongoDB (Etapa 10; NC-004.6)
- [ ] T016 [US4] *(Etapa 10)* Implementar en `src/backend/plugins/mongodb/` **solo** el dialecto y el mapeo (inferencia de esquema y mapeo documental). Depende de 013 T019 a T022; el tipo canónico `document` y su codificación son de 013 T021 y T022. Es la misma entrega que las tareas MongoDB de 013 (driver y conformidad) (ajustado 2026-12-29, tercer Analyze, TA-13). **Salida**: MongoDB pasa la suite de `tests/contract/` y migra de ida y vuelta la base de prueba con todos los tipos canónicos, sin cambios fuera de `src/backend/plugins/mongodb/` salvo los de 013 T021 y T022

**Salida**: NC-004.6 cumplida (MongoDB con su mapeo documental); coincide con la salida de la Etapa 10 de `documentation/ROADMAP.md`.

## Pulido
- [ ] T017 Escribir `documentation/PLUGIN_GUIDE.md` y validar con un plugin de ejemplo
- [ ] T018 Validar `quickstart.md` y registrar la salida de `make verify` en `documentation/PROGRESS.md`

## Brechas N1/N2 (ANALISIS-DE-BRECHAS)

- [ ] T019 [P] *(Etapa 3: PostgreSQL, MySQL/MariaDB, Oracle y SQLite; Etapa 4: SQL Server, tras T013)* Puerto y *capability* `targetLock` en los plugins de PostgreSQL, SQL Server, MySQL/MariaDB, Oracle y SQLite (tabla de control) con test de contrato. La casilla se marca al cerrar la parte de SQL Server (ajustado 2026-12-29, tercer Analyze, TA-12).
- [ ] T020 [P] *(Etapa 3: PostgreSQL y Oracle; Etapa 4: SQL Server, tras T013)* Puerto `objectDependencies` para PostgreSQL, SQL Server y Oracle; test de contrato con un procedimiento que lee una tabla y escribe otra, y aviso de SQL dinámico no detectable. La casilla se marca al cerrar la parte de SQL Server (ajustado 2026-12-29, tercer Analyze, TA-12).

## Reauditoría 2026-12-19 (NC-004.11)

- [ ] T021 [P] *(Etapa 3: PostgreSQL, MySQL/MariaDB, Oracle y SQLite; Etapa 4: SQL Server, tras T013; la casilla se marca al cerrar la parte de SQL Server; ajustado 2026-12-29, tercer Analyze, TA-12)* Capabilities `transactionalWrites` (`per_batch` | `none`, por tabla donde el motor lo decida) y `supportsLedger` en `DialectCapabilities` (`src/backend/application/ports/dialect/`), con la clasificación de NC-007.15 en cada plugin y un caso de contract test por valor declarado (por ejemplo, una tabla InnoDB y una MyISAM en MySQL). Suma `supportsTriggerDisable` (`false` en MySQL, MariaDB y SQLite), que usa 007 NC-007.20 (5). Tests primero. **Salida**: el plugin falso declara los tres campos y la suite rechaza un plugin que no los declare (ajustado 2026-12-29, revisión independiente).

## Dependencias
Fase 1 → 2 → US1 → US2 → US3 → US4. T022, T023 y T024 van dentro de US3. La parte SQL Server de T019 a T021 depende de T013. T016 depende de 013 T019 a T022. El mapeo de objetos programáticos (§9.13) se coordina con la feature 006.
