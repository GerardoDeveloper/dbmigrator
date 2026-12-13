---
description: "Lista de tareas de la feature 007 — Motor de migración"
---

# Tareas: Motor de migración

**Prerrequisitos**: 001, 002, 004, 006. **Origen**: Fases 6–8, 11 y 12 de §18 (el orden original tiene incoherencias, ver NC-007.7). Pruebas primero.
**Rutas**: según §5; lo que no figura en §5 está marcado «(propuesto)».

## Fase 1: Preparación
- [ ] T001 [P] Aplicar NC-007.1/007.2 (resueltas) y fijar `RUN_STATUSES` y grafo de transiciones en `src/domain/run/`
- [ ] T002 [P] Definir `PhaseCode` y pesos (NC-007.3) en `src/domain/run/phases.ts`
- [ ] T003 [P] Definir el contrato `MigrationEngine` (§9.1) en `src/application/ports/` y el protocolo main⇄engine en `src/engine-host/protocol.ts` (§12.2)

## Fase 2: Fundacional
- [ ] T004 Implementar `RunStateMachine` con intención previa y tests de todas las transiciones
- [ ] T005 Implementar `idempotencyKey` por lote y extender `batch` (NC-002.3)

## Fase 2b: Historia 1b — Preflight y dry-run (P1)
- [ ] T005b [P] [US1b] Tests de cada regla de preflight y del dry-run sin escrituras en el destino
- [ ] T005c [US1b] Implementar reglas en `src/application/preflight/` y `plan:measureSpeed`

## Fase 3: Historia 1 — Pipeline con memoria constante (P1) 🎯 MVP
- [ ] T006 [P] [US1] Property-based del chunker (rangos disjuntos y completos) en `tests/unit/` (propuesto: `application/chunker.test.ts`)
- [ ] T007 [P] [US1] Test de bench/caos: memoria constante con 10× filas en `tests/bench/memory.bench.ts`
- [ ] T008 [US1] Implementar planificador de chunks y pipeline con *backpressure* en `src/application/pipeline/` y `src/engine-host/worker-pool/`
- [ ] T009 [US1] Estrategia para tablas sin PK (§9.3)

## Fase 4: Historia 2 — Pausa, reanudación y cancelación (P1)
- [ ] T010 [P] [US2] Test de caos: SIGKILL en cada etapa → reanudación equivalente
- [ ] T011 [US2] Implementar checkpoints, reanudación y resolución de `commit_uncertain` en `src/application/use-cases/execution/` (ResumeRun) (recuperación detallada: propuesto)

## Fase 5: Historia 3 — Estrategias de escritura (P1)
- [ ] T012 [P] [US3] Test de caos: fallo antes del swap deja destino intacto
- [ ] T013 [US3] Implementar escritor directo, upsert y append (contract tests del `Upserter`)
- [ ] T014 [US3] Implementar staging-swap con `_dbm_stage_<tabla>` / `_dbm_old_<tabla>` (reglas de NC-007.5, resuelta)

## Fase 6: Historia 5 — Robustez (P1)
- [ ] T015 [P] [US5] Tests de clasificación de errores, reintentos, *circuit breaker*, Toxiproxy y watchdog (30 s sin heartbeat → reinicio, máx. 3 en 30 min)
- [ ] T016 [US5] Implementar manejo de errores, `row_reject`, apagado seguro, monitor de energía/suspensión, `heartbeat.ts` y supervisor en `src/main/supervisor/`

## Fase 7: Historia 4 — Gobernadores (P2)
- [ ] T017 [P] [US4] Tests de decisiones del Load Governor y del control de memoria con reloj falso
- [ ] T018 [US4] Implementar `LoadGovernor` en `src/application/policies/` y registro de `throttle_decision` (NC-007.9 para benchmarks)

## Fase 8: Historia 6 — Ejecución y progreso (P2)
- [ ] T019 [P] [US6] E2E de la pantalla de ejecución en `tests/e2e/execution.spec.ts`
- [ ] T020 [US6] Implementar pantalla y servicio de progreso (≤ 4 actualizaciones/s, ETA estable)

## Fase 9: Historia 7 — Rollback (P2)
- [ ] T021 [P] [US7] Tests de rollback con y sin staging
- [ ] T022 [US7] Implementar rollback y backup previo (copia `_dbm_bak_*` + nativo opcional, NC-007.6)

## Pulido
- [ ] T023 Despliegue de objetos programáticos (NC-007.4) en coordinación con 006
- [ ] T024 Validar `quickstart.md`; registrar la salida de `make verify` en `docs/PROGRESS.md`

## Brechas N1 (ANALISIS-DE-BRECHAS)

- [ ] T025 [P] Bloqueo de destino (FR-014): uso del puerto `TargetLock`, `TARGET_LOCKED` en preflight, renovación por latido, liberación y recuperación al reanudar; test de integración con dos Runs contra el mismo destino desde dos procesos.
- [ ] T026 [P] Huella de esquema por tabla (FR-015) en `src/domain/plan/`; chequeo antes de cada tabla, al reanudar y cada N chunks; test de caos que ejecuta un `ALTER TABLE` en el origen a mitad de la tabla.
- [ ] T027 *Benchmarks* de FR-016 en `tests/bench/` con línea base guardada y umbral de regresión del 10 %.

## Dependencias
US1 → US2 → US3 → (US5, US4) → US6 → US7. NC-007.1, NC-007.5 y NC-002.3 bloquean la implementación de T004, T014 y T005 respectivamente.
