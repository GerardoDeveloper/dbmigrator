---
description: "Lista de tareas de la feature 005 — Compatibilidad SQL Server 2008+"
---

# Tareas: Compatibilidad SQL Server 2008 en adelante

**Prerrequisitos**: 003, 004. **Origen**: §29 y AC-F4-SQL2008-*. Pruebas primero.
**Rutas**: el dialecto y el mapeo en `src/backend/plugins/mssql/…` (según §5 y §29.2, solo TS); el plano de datos (TLS, TDS, NTLM, lector, carga masiva) en `src/backend/drivers/go/mssql/` (011 T014–T017 y T030). Lo que no figura allí está marcado «(propuesto)». Etapa 4 de `documentation/ROADMAP.md`, salvo la parte (b) de T015 (Etapa 5).

## Fase 1: Preparación
- [ ] T001 [P] NC-005.1 a NC-005.3 (resueltas; NC-003.2 resuelta; 005.4 era duplicada): ya incorporadas en `spec.md`; sin trabajo propio. Se prueban en T002 (ciclo de vida), T003 (conexión legacy), T017 con 011 T037 (huella del certificado SHA-1, NC-005.2) y T015 (infraestructura de pruebas); se conserva el ID para trazabilidad
- [ ] T002 [P] Definir `SqlServerVersionInfo` y tabla de ciclo de vida actualizada (NC-005.1) en `src/backend/plugins/mssql/version/features.ts`
  - Campos con restricciones (`data-model.md`): `supportedVersions.min` = `10.0`; `compatibility_level` de 80 a 170 (manda el mínimo entre servidor y nivel); `MssqlFeatures` inmutable; prohibido comparar versiones fuera de esta tabla (regla de lint)

**Salida**: la versión y el ciclo de vida se resuelven por fecha para 2008 a 2025 (base de FR-001 y FR-009).

## Fase 2: Historia 1 — Conexión legacy (P1)
- [ ] T003 [P] [US1] Test de integración: conexión a 2008 R2 con y sin `allowLegacyProtocols`; e instancia con nombre por SQL Browser (UDP 1434) y por puerto fijo, comprobando que se informa cuál funcionó (US1 AC6) (ajustado 2026-12-29, tercer Analyze, TA-29)
- [ ] T004 [US1] Política TLS legacy por perfil: la decisión y el `security_event` en `core`; la negociación TLS/TDS y NTLM en `src/backend/drivers/go/mssql/` (011 T015–T016, `tlsmin`; el sidecar no relaja TLS por su cuenta); la autenticación Windows/Kerberos/NTLM es 011 T030. Suma la instancia con nombre: SQL Browser (UDP 1434) y puerto fijo, informando cuál funcionó (US1 AC6) (ajustado 2026-12-29, tercer Analyze, TA-29)
- [ ] T017 [US1] *(Etapa 4)* Tests primero e implementación de la huella SHA-256 del certificado por perfil (NC-005.2; Analyze, AN-23): campo en `ConnectionProfile` (`src/backend/shared/contracts/`), pantalla de primera confirmación (TOFU) en `src/frontend/features/connections/`, insignia ámbar «certificado heredado fijado», `security_event` y rechazo si el certificado cambia. Nunca se resuelve con `trustServerCertificate`. Depende de 003 T010 y 011 T037 (verificación exacta en Go). **Salida**: E2E de la primera confirmación y test de integración que rechaza un certificado distinto

**Salida**: FR-002 y SC-003 (toda conexión con TLS heredado o `trustServerCertificate` deja `security_event` e insignia roja).

## Fase 3: Historia 2 — SQL compatible con 2008 (P1)
- [ ] T005 [P] [US2] Test estático que rechaza funciones posteriores a 2008 en `tests/unit/` (propuesto: `plugins/mssql/sql-allowed.test.ts`)
- [ ] T006 [US2] [US3] Implementar la introspección por QuerySets en `src/backend/plugins/mssql/introspection/` (TS) y la lectura keyset con `TOP (@n)`, `TEXTSIZE` y opciones de sesión en `src/backend/drivers/go/mssql/` (011 T016)
- [ ] T007 [US2] Declarar `capabilities` según versión detectada

**Salida**: FR-003 y FR-004; SC-001 (consultas de introspección sin error de sintaxis en cada versión).

## Fase 4: Historia 3 — Consistencia (P2)
- [ ] T008 [P] [US4] Test de integración de snapshot/`SNAPSHOT` isolation y degradación con advertencia; y en 2008/2008 R2, lectura desde *log shipping* en `STANDBY` o desde un *snapshot* sobre el *mirror*, con el retraso medido por `LoadProbe` (US4 AC4). El *snapshot* del *mirror* lo crea el DBA: la app solo lee de él. En las VM Express se prueba `STANDBY`; el *mirror*, con un doble del catálogo (ajustado 2026-12-29, tercer Analyze, TA-29)
- [ ] T009 [US4] Implementar `database_snapshot`/aislamiento según edición. Esta tarea es dueña de `database_snapshot`, incluido su ciclo de vida (US3 AC3); 009 T014 solo lo integra (Analyze, AN-40). Implementa el `SnapshotManager` de SQL Server (matriz de 004 T024). Crear y borrar el *snapshot* escribe en el origen: antes se registra la intención (`ddl_statement` y `security_event`), pasa por `OperationAuthorizer` (001 T059) y exige confirmación. El *snapshot* se conserva en `paused`, `commit_uncertain`, `recovery_required` y `manual_intervention_required`, y se reutiliza al reanudar; tras una caída **no** se borra. Se elimina cuando el Run llega a `completed`, `completed_with_warnings`, `failed`, `cancelled` o `rolled_back`; reanudar desde `failed` o `cancelled` (o correr `rerunFailedTables`) cae en «ya no existe». Sin credencial en ese momento, queda como limpieza pendiente visible y se hace al volver a desbloquear; que ya no exista al limpiar no es un error. Si al reanudar no existe (se lo busca por la intención), el Run no sigue solo: la persona acepta continuar con consistencia por tabla (queda en la traza y el reporte) o cancela (ajustado 2026-12-29, segundo Analyze, ER-46). Suma la lectura en 2008/2008 R2 desde *log shipping* en `STANDBY` o desde un *snapshot* sobre el *mirror*, con el retraso medido por `LoadProbe` (US4 AC4). Sobre el *mirror*, el *snapshot* lo crea el DBA: la app solo lee de él, nunca lo crea ni lo borra ahí, y el ciclo de vida de arriba no se le aplica (ajustado 2026-12-29, tercer Analyze, TA-29). Se entrega en dos partes: **(a)** *Etapa 4*: todo lo anterior salvo lo de (b); depende de 001 T059, de 007 T011 y T042 y de la parte SQL Server de 004 T022 (`LoadProbe`). **(b)** *Etapa 5*: los finales `rolled_back` y `rerunFailedTables` se prueban junto con 007 T022 y T044. La casilla se marca al cerrar (b). **Salida**: test de integración de cada caso: ningún *snapshot* queda tras `completed`, `completed_with_warnings`, `failed`, `cancelled` o `rolled_back`, y se conserva en los otros cuatro estados; reanudar desde `failed` o `cancelled` pide aceptar o cancelar; tras una caída y reapertura sigue y se reutiliza; si falta (también si se cayó entre la intención y la creación), no sigue sin aceptación; sin credencial queda la limpieza pendiente; sin autorización no se crea; lee desde *log shipping* en `STANDBY` y desde un *snapshot* sobre el *mirror* (con un doble del catálogo, sin crearlo), con el retraso medido

**Salida**: FR-005 (lectura consistente sin modificar la configuración de producción). La lectura desde el *mirror* queda anotada como «no probado contra un servidor real»; no frena el cierre (ajustado 2026-12-29, tercer Analyze, TA-29).

## Fase 5: Historia 8 — Estado de soporte (P3)
- [ ] T010 [US8] Insignia de ciclo de vida en la UI del Paso 1 (usa los componentes base de 010 Fases 1–2, Etapa 1)

**Salida**: FR-009 (versión, edición, service pack e insignia visibles).

## Fase 6: Historias 5–7 — Tipos, destino SQL Server y RDS PostgreSQL
- [ ] T011 [P] [US3] [US5] Tests de round-trip y fidelidad de cada fila de §29.6, colaciones CI/AS y `TEXTSIZE`/code pages
- [ ] T012 [US5] Implementar el mapeo de §29.6 en `src/backend/plugins/mssql/types/` (coordinar con NC-004.3)
  - Campos con restricciones (`data-model.md`, con NC-004.3 y NC-004.4): `money` → `decimal(19,4)` y `smallmoney` → `decimal(10,4)`; `datetime2(7)` y `time(7)` son `LOSSY` hacia PostgreSQL; `rowversion` excluida por defecto; `sql_variant` y los tipos CLR, `UNSUPPORTED` por defecto
- [ ] T013 [US6] Destino 2008+ (§29.7): generación de DDL y `sp_rename` en transacción en `src/backend/plugins/mssql/ddl/` (TS); `MERGE … HOLDLOCK` y carga masiva (bulk) en `src/backend/drivers/go/mssql/` (011 T015–T016). Son la implementación de `AtomicRenamer` y `StagingMerger` de SQL Server (matriz de 004 T024)
- [ ] T014 [US7] Preflight específico de RDS PostgreSQL (§29.8) con los checks de RDS en `src/backend/plugins/postgres/preflight/` detrás del puerto genérico de preflight que define 004 T001 (ER-48); `src/backend/application/preflight/` solo orquesta, sin lógica por motor (Art. II; 001 T007 `check:forbidden`; SC-002)

**Salida**: FR-006, FR-007 y FR-008; SC-001 (ningún texto truncado ni mal decodificado).

## Pulido
- [ ] T015 Implementar la matriz de §29.9 más 2025 y la autenticación integrada/Kerberos (PR: 2017+; nightly/release: 2008–2016; NC-005.6) y los criterios `AC-F4-SQL2008-*`, en dos partes (segundo Analyze, ER-22): **(a)** *Etapa 4*: conexión, introspección, DDL, tipos y conteo; **(b)** *Etapa 5*: L0 a L7 (feature 008) y aprobación de cada fila. La casilla se marca al cerrar (b). Las VM de 2008–2016 usan SQL Server Developer (gratuita) para 2014 y 2016, y Express para 2008, 2008 R2 y 2012, más ISOs de evaluación de Windows Server, sin suscripción de Visual Studio; los límites de Express solo afectan a esas tres versiones, y las pruebas que Express no soporta se marcan «no aplica en esta edición», con motivo, y no bloquean la fila (ver `spec.md`, NC-005.6)
- [ ] T016 Validar `quickstart.md` y registrar la salida de `make verify` en `documentation/PROGRESS.md`

**Salida**: en la Etapa 4, T015 (a) en verde por versión; en la Etapa 5, FR-010 y SC-001 a SC-003: cada versión se declara soportada solo si pasa toda su fila de §29.9.

## Dependencias
US1 → US2 → US3 → US4 y US5 → US6/US7; US8 (insignia) es independiente. T017 depende de 011 T037. T009 (a) depende de 001 T059, de 007 T011 y T042 y de la parte SQL Server de 004 T022; T009 (b), de 007 T022 y T044; T014, de 004 T001.
