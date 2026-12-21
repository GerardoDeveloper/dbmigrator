---
description: "Lista de tareas de la feature 007 — Motor de migración"
---

# Tareas: Motor de migración

**Prerrequisitos**: 001, 002, 004, 006; y **008** solo para T030 (el digest L1 de `BatchReconciler` depende de 008 T010, reauditoría 2026-12-19, hallazgo 24). **Origen**: Fases 6–8, 11 y 12 de §18 (el orden original tiene incoherencias, ver NC-007.7). Pruebas primero.
**Rutas**: según §5; lo que no figura en §5 está marcado «(propuesto)». Etapa 4 de `documentation/ROADMAP.md`.

## Fase 1: Preparación
- [ ] T001 [P] Fijar `RUN_STATUSES` y el grafo de transiciones completo en `src/backend/domain/run/` (NC-007.1 y 007.2, ya incorporadas en `spec.md`)
- [ ] T002 [P] Definir `PhaseCode` y pesos (NC-007.3) en `src/backend/domain/run/phases.ts`
- [ ] T003 [P] Definir el contrato `MigrationEngine` (§9.1) en `src/backend/application/ports/` y el protocolo main⇄engine en `src/backend/engine-host/protocol.ts` (§12.2)

**Salida**: el dominio compila con el grafo y los pesos; base de SC-002 (estados y fases fijados).

## Fase 2: Fundacional
- [ ] T004 Implementar `RunStateMachine` con intención previa y tests de todas las transiciones
- [ ] T005 Implementar `idempotencyKey` por lote y extender `batch` (NC-002.3)

**Salida**: SC-002 (base): toda transición pasa por la intención previa y el reintento de un lote no duplica filas.

## Fase 2b: Historia 1b — Preflight y dry-run (P1)
- [ ] T005b [P] [US1b] Tests de cada regla de preflight y del dry-run sin escrituras en el destino
- [ ] T005c [US1b] Implementar reglas en `src/backend/application/preflight/` y `plan:measureSpeed`

**Salida**: el dry-run no escribe en el destino (test) y cada regla de preflight tiene su caso positivo y negativo (§9.2).

## Fase 3: Historia 1 — Pipeline con memoria constante (P1)
- [ ] T006 [P] [US1] Property-based del chunker (rangos disjuntos y completos) en `tests/unit/` (propuesto: `application/chunker.test.ts`)
- [ ] T007 [P] [US1] Test de bench/caos: memoria constante con 10× filas en `tests/bench/memory.bench.ts`
- [ ] T008 [US1] Implementar planificador de chunks y pipeline con *backpressure* en `src/backend/application/pipeline/` y `src/backend/engine-host/worker-pool/`. **Reparto con `lib`** (Art. II, 015 FR-042; reauditoría 2026-12-19, hallazgo 9): la parte genérica —cola acotada con *backpressure* y créditos— va en `src/backend/lib/pipeline/`, y el *token bucket* en `src/backend/lib/rate-limit/`, sin conocer motores, planes ni tablas, con sus pruebas y su `README.md`; `application/pipeline/` las **compone** (chunker keyset, conversión, escritor) y no las reimplementa. Ningún código de esos módulos antes de que 015 T033a (TS) esté activo
- [ ] T009 [US1] Estrategia para tablas sin PK (§9.3)

**Salida**: SC-001 (memoria constante con 10× filas).

## Fase 4: Historia 2 — Pausa, reanudación y cancelación (P1)
- [ ] T010 [P] [US2] Test de caos: SIGKILL en cada etapa → reanudación equivalente
- [ ] T011 [US2] Implementar checkpoints, reanudación y resolución de `commit_uncertain` en `src/backend/application/use-cases/execution/` (ResumeRun) (recuperación detallada: propuesto; reglas de evidencia y ledger en NC-007.12, tareas T028–T033)

**Salida**: SC-002 (tras SIGKILL en cualquier etapa, mismos conteos y hashes que una ejecución sin cortes).

## Fase 5: Historia 3 — Estrategias de escritura (P1)
- [ ] T012 [P] [US3] Test de caos: fallo antes del swap deja destino intacto
- [ ] T013 [US3] Implementar escritor directo, upsert y append (contract tests del `Upserter`)
- [ ] T014 [US3] Implementar staging-swap con `_dbm_stage_<tabla>` / `_dbm_old_<tabla>` (reglas de NC-007.5, resuelta)

**Salida**: SC-003 (un fallo antes del intercambio deja el destino original intacto).

## Fase 6: Historia 5 — Robustez (P1)
- [ ] T015 [P] [US5] Tests de clasificación de errores, reintentos, *circuit breaker*, Toxiproxy y watchdog (30 s sin heartbeat → reinicio, máx. 3 en 30 min)
- [ ] T016 [US5] Implementar manejo de errores, `row_reject`, apagado seguro, monitor de energía/suspensión, `heartbeat.ts` y supervisor en `src/backend/main/supervisor/`

**Salida**: SC-002 bajo fallas de red y de proceso (Toxiproxy y watchdog en verde); fallas ambiguas clasificadas como `commit_uncertain`, sin reintento automático.

## Fase 7: Historia 4 — Gobernadores (P2)
- [ ] T017 [P] [US4] Tests de decisiones del Load Governor y del control de memoria con reloj falso
- [ ] T018 [US4] Implementar `LoadGovernor` en `src/backend/application/policies/` y registro de `throttle_decision` (NC-007.9 para benchmarks)

**Salida**: SC-004 (base): el governor reduce y pausa según umbrales y deja `throttle_decision` en la traza.

## Fase 8: Historia 6 — Ejecución y progreso (P2)
- [ ] T019 [P] [US6] E2E de la pantalla de ejecución en `tests/e2e/execution.spec.ts`
- [ ] T020 [US6] Implementar pantalla y servicio de progreso (≤ 4 actualizaciones/s, ETA estable) (usa los componentes base de 010 Fases 1–2, Etapa 1)

**Salida**: E2E T019 en verde; la UI no supera 4 actualizaciones/s y responde en < 100 ms durante una migración (001, objetivos de rendimiento).

## Fase 9: Historia 7 — Rollback (P2)
- [ ] T021 [P] [US7] Tests de rollback con y sin staging
- [ ] T022 [US7] Implementar rollback y backup previo (copia `_dbm_bak_*` + nativo opcional, NC-007.6)

**Salida**: SC-003 y rollback verificado con y sin staging (T021).

## Pulido
- [ ] T023 Despliegue de objetos programáticos (NC-007.4) en coordinación con 006. **Salida**: test de integración que despliega en el destino una vista y un procedimiento de un origen de prueba, comprueba el `SchemaObjectStatus` de cada uno en la traza y que el reporte los lista (006 FR-008, 002 NC-002.6); un objeto no desplegable queda como «no migrado» con su motivo
- [ ] T024 Validar `quickstart.md`; registrar la salida de `make verify` en `documentation/PROGRESS.md`

**Salida**: SC-001 a SC-004 demostrados; SC-004 en el hardware de referencia solo en la Etapa 11 (001 T056).

## Brechas N1 (ANALISIS-DE-BRECHAS)

- [ ] T025 [P] Bloqueo de destino (FR-014): uso del puerto `TargetLock`, `TARGET_LOCKED` en preflight, renovación por latido, liberación y recuperación al reanudar; test de integración con dos Runs contra el mismo destino desde dos procesos.
- [ ] T026 [P] Huella de esquema por tabla (FR-015) en `src/backend/domain/plan/`; chequeo antes de cada tabla, al reanudar y cada N chunks; test de caos que ejecuta un `ALTER TABLE` en el origen a mitad de la tabla.
- [ ] T027 *Benchmarks* de FR-016 en `tests/bench/` con línea base guardada y umbral de regresión del 10 %. Estos *benchmarks* se reutilizan en la Etapa 11 (001 T056, pruebas de carga en el hardware de referencia). **Salida**: SC-004 en el entorno de desarrollo y falla de CI ante una regresión mayor al 10 %.

## Reconciliación de `commit_uncertain` (NC-007.12)

- [ ] T028 [P] [US2] Tests primero del ledger `_dbm_batch_ledger`: creación en el esquema destino con `quoteIdent`, columnas de NC-007.12 y fila insertada en la misma transacción que las filas del lote (rollback de ambas si falla). Contract test común a todos los plugins transaccionales.
- [ ] T029 [US2] Implementar la creación del ledger en `engine` (`src/backend/application/pipeline/`, puerto en `application/ports/`): `engine` crea la tabla `_dbm_batch_ledger` como objeto auxiliar en `ddl_statement` y arma el `ledger_write` (T035); el alta de cada fila la ejecuta el escritor (TS) o el sidecar (Go/Java) dentro de la misma transacción del lote, según NC-011.7; visible en Revisión y en la confirmación del perfil «Seguro para producción»; baja al final solo sin lotes inciertos y con validación terminada (si no, se conserva).
- [ ] T030 [US2] **Se ejecuta en la Etapa 5** (depende de 008 T010, digest L1; hallazgo 24). Implementar `BatchReconciler` (Strategy: ledger | evidencia por conteo y digest L1) en `src/backend/application/use-cases/execution/`: consulta por `idempotency_key`; sin ledger compara conteo y digest del rango; rango vacío solo cuenta como «no confirmado» si la estrategia escribe en tabla o *staging* creado por este Run; el resto → `manual_intervention_required`; tablas sin clave → `manual_intervention_required` o recarga (NC-008.4). Sin reenvío fuera de una reanudación iniciada por el operador.
- [ ] T031 [P] [US2] **Se ejecuta en la Etapa 10** (MongoDB y dBase llegan en esa etapa; hallazgo 24). Tests del respaldo sin ledger con motores no transaccionales (MyISAM, MongoDB *standalone*, dBase/FoxPro): coincide, rango vacío con tabla del Run, rango vacío con tabla preexistente y rango parcial.
- [ ] T032 [P] [US2] **Se ejecuta en la Etapa 10** para MongoDB con réplica (los demás motores, en su etapa; hallazgo 24). Test de inyección de fallas por motor (`test-hardened`, Toxiproxy): cortar la conexión **después de enviado el `COMMIT` y antes de la respuesta**, con la transacción efectivamente confirmada y con ella revertida; en PostgreSQL, SQL Server, Oracle, MySQL/MariaDB InnoDB, SQLite y MongoDB con réplica. Verifica cero duplicados, cero pérdidas y que el lote nunca se reenvía en la misma ejecución.
- [ ] T033 [US2] Test E2E de reanudación: con un lote incierto probado como no confirmado, el operador reanuda y el lote se reenvía una sola vez; con evidencia insuficiente el Run queda `manual_intervention_required`. Cierra FR-017 y los escenarios 4 a 6 de la historia 2.

**Salida**: FR-017 demostrado por T028–T033 con fallas inyectadas en cada motor transaccional; ningún lote incierto se reenvía sin reanudación explícita.

## Reauditoría 2026-12-19 (NC-007.13 a NC-007.17)

- [ ] T034 [P] [US2] Tests primero: `CommitState` y escritura del ledger por el protocolo (NC-011.7, tareas 011 T033 y T034): la parada con un lote `sent_unacked` termina `commit_uncertain` por la transición `cancelling → commit_uncertain` (NC-007.14); el grafo de T001 rechaza cualquier otra. Cierra T001 y T004 con la transición nueva.
- [ ] T035 [US2] Armar el `ledger_write` en `engine` con el dialecto (tabla `_dbm_batch_ledger`, columnas y valores por parámetros, `quoteIdent` sobre la lista blanca) y adjuntar el bloque `batch{…}` a cada `WriteBatch` y `CopyChunk`; crear el ledger o reutilizarlo si existe (NC-007.16). Reemplaza el alta del ledger «en el escritor» de T029 donde esa tarea habla de la ejecución: el sidecar no decide nada.
- [ ] T036 [P] [US2] Tests de NC-007.15: clasificación `transactionalWrites` por motor (tabla de NC-007.15), Excel con archivo temporal y renombrado, lotes de MongoDB acotados por `MONGO_TXN_MAX_BYTES` y `MONGO_TXN_MAX_MS`, y reanudación de un lote `partial` en un motor `none` (borrar por clave del rango y recargar; sin PK o clave única → `manual_intervention_required`).
- [ ] T037 [US2] Implementar NC-007.15 y NC-007.16 en `BatchReconciler` (T030): elección por `transactionalWrites` y `supportsLedger`, respaldo por conjunto de claves cuando las colaciones difieren, reemplazo idempotente por clave, y el chequeo de permiso del ledger en el preflight (advertencia y aceptación explícita en no-producción; bloqueo y exportación del DDL en producción). Depende de T030 y de 004 T021 (NC-004.11).
- [ ] T038 [P] Tests de NC-007.13 y NC-007.17: definición de «estrategia destructiva» (cada estrategia clasificada; `append` no) y, con `targetMode: existing`, las tablas emparejadas saltean `schema`, `constraints_indexes`, `sequences` y `programmable_objects` sin resincronizar identity ni secuencias.
- [ ] T039 [US2] Implementar NC-007.13, NC-007.14 (sin reanudación automática de estados inciertos) y NC-007.17 en `application/use-cases/execution/` y `application/preflight/`. Coordina con 006 (NC-006.7 y NC-006.8) y 009 (NC-009.7).

**Salida**: NC-007.13 a NC-007.17 demostradas por T034–T038; ninguna reanudación automática sobre un estado incierto.

## Verificación formal del ledger (FR-018, NC-007.18; pedido de Gerardo, 2026-12-20)

- [ ] T040 [US2] Modelo `src/backend/tla-tsTest/batch-ledger.tla.ts` (015 FR-043): escritor, sidecar, `COMMIT`, caída en cualquier punto y reanudación del operador; invariantes de FR-018 (ninguna fila perdida ni duplicada, un lote `commit_uncertain` no se reenvía en la misma ejecución, intención antes del efecto) y la vivacidad de la reanudación, cada una con TSDoc que cita su FR/NC. Corre con `make test-tla` y los agentes evalúan el resultado según 015 FR-043: un contraejemplo corrige el diseño o el código (y después el modelo), nunca la propiedad. **Depende de 015 T034** (instala `tla-ts` y la carpeta) **y de T028, T034 y T035** (el protocolo del ledger que modela; T035 reemplaza el alta del ledger de T029, FR-018 (a)); el modelo incluye la consulta del ledger por `idempotency_key` al reanudar. Se corre **antes** de T032 y T033 para que el diseño esté verificado antes de las pruebas de inyección de fallas. **Salida**: `make test-tla` en verde con el modelo y su extracto real en `documentation/PROGRESS.md`.

## Destino existente: huella por tabla (NC-007.19; tercera auditoría, H-11)

- [ ] T041 [US2] Tests primero e implementación de NC-007.19: huella del destino por tabla emparejada (cálculo, recálculo antes de cada tabla y al reanudar), `TARGET_SCHEMA_CHANGED` por tabla, `PLAN_CHANGED` con `target_schema_changed` en `run:start` y caso 5 de NC-007.12 enmendado (tabla preexistente con rango vacío → `manual_intervention_required`). Depende de T030 y T038. Coordina con 006 (NC-006.8) y 019.

## Dependencias
US1 → US2 → US3 → (US5, US4) → US6 → US7. NC-007.1, NC-007.5 y NC-002.3 bloquean la implementación de T004, T014 y T005 respectivamente.
