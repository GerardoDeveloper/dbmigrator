# Plan de implementación: Motor de migración

**Rama**: `007-motor-de-migracion` | **Fecha**: 2026-12-12 | **Spec**: [spec.md](spec.md)
**Depende de**: 001, 002, 004, 006

## Resumen

Implementar el motor en el proceso `engine-host`: máquina de estados del Run, orquestador de fases (T042), planificador de chunks *keyset*, pipeline con *backpressure*, estrategias de escritura (staging-swap por defecto), idempotencia y recuperación, gobernadores de carga y memoria, robustez/contingencias, rollback y la pantalla de ejecución.

## Contexto técnico

**Lenguaje**: TypeScript estricto; `worker_threads` para CPU intensiva (codificación canónica, hashing)
**Pruebas**: unit del dominio (máquina de estados), contract (Upserter, chunker), caos (SIGKILL, Toxiproxy, disco lleno), property-based (chunking, batching), bench de volumen
**Restricciones**: memoria O(1); escritor único de trazas (main); eventos críticos con `Ack`

## Verificación de la constitución

| Principio | Estado |
|---|---|
| Constitución 1.12.2 (Arts. I a XX) | ✅ Se verifica contra la versión 1.12.2 (Analyze de Spec-kit 2026-12-28, AN-41; segundo Analyze 2026-12-29) |
| XIII. Eficiencia algorítmica | ✅ Dependen de N: planificador de chunks y pipeline, O(filas) con memoria O(1); orden de carga por FK, O(tablas + FK); huella de esquema, O(columnas log columnas); reconciliación, O(lotes) con búsqueda por clave; `listRejects`, paginado; `rerunFailedTables` y `dropOldTables`, O(tablas). Nada cuadrático |
| XX. Equipo (015 FR-044) | ✅ `expert-migration` (motor, recuperación, `tla-ts`); `expert-drivers-go` (011 T038) y `expert-drivers-java` (bombeo en Java); `expert-frontend-angular` (pantalla de ejecución) |
| II. Capas y módulos genéricos (`lib`) | ✅ Del pipeline van a `lib` solo las partes que no conocen el dominio: la cola acotada con *backpressure* y créditos en `src/backend/lib/pipeline/`, y el *token bucket* en `src/backend/lib/rate-limit/` (el Load Governor la usa para limitar). `application/pipeline/` las compone con el chunker keyset, la conversión y el escritor, que sí conocen motores y planes. El reloj, el logger y los límites entran por parámetros |
| IV. Memoria O(1) | ✅ |
| VI. Trazabilidad | ✅ NC-002.3 resuelta: `batch` obligatorio con columnas de recuperación |
| VII. Producción | ✅ NC-007.5 resuelta: reglas de staging-swap en `spec.md`. El *staging* se valida antes del intercambio (NC-007.21). En la recuperación, en tablas que el Run no creó no se trunca ni se borra por rango, salvo con `truncate_and_load` (NC-007.20). El rollback sigue una tabla por estrategia (NC-007.25) y los objetos auxiliares llevan sufijo por Run (NC-007.26) |
| XVIII. Patrones de diseño (1.8.1) | ✅ Es la feature con más variantes intercambiables: Strategy para la **carga** (INSERT, COPY, *bulk*), la **consistencia de lectura**, la política del Load Governor y la estrategia de rollback, cada una con la misma suite de *contract tests*; Pipeline lectura → conversión → escritura con memoria O(1); Unit of Work por chunk. Sin `if`/`switch` por motor |
| XIX. SDD/ODD (1.8.1) | ✅ Se construye por SDD; un defecto local contra esta spec va por ODD, y cambiar el protocolo de chunks o el esquema de trazas corta a SDD |

## Estructura de la documentación

```text
documentation/specs/007-motor-de-migracion/
├── spec.md · plan.md · quickstart.md · tasks.md
├── data-model.md
├── research.md                                  # §9.4
├── contracts/interfaz-migration-engine.md       # §9.1
└── implementation-details/
    ├── fases-pipeline-y-rendimiento.md          # §9 (2, 3, 5, 7, 8)
    ├── recuperacion-idempotencia-y-rollback.md  # §9.10, 9.11, 15.6
    ├── robustez-y-contingencias.md              # §15.1–15.5
    ├── ejecucion-y-barra-de-progreso.md         # §11.8
    └── ux-ejecucion.md                          # §27.5 Ejecución
```

## Estructura del código fuente

```text
src/backend/domain/run/                              # RunStatus, RunStateMachine (§5)
src/backend/domain/chunk/                            # (§5)
src/backend/application/use-cases/execution/         # StartRun, PauseRun, CancelRun, ListRuns/GetRun/ListResumable (T049), ResumeRun, RollbackRun (§5)
src/backend/application/pipeline/                    # (§5) compone lib/pipeline y lib/rate-limit
src/backend/lib/pipeline/                            # cola acotada con backpressure y créditos (genérico, Art. II)
src/backend/lib/rate-limit/                          # token bucket (genérico, Art. II)
src/backend/application/policies/                    # LoadGovernor, … (§5)
src/backend/application/preflight/                   # reglas de preflight (§5)
src/backend/engine-host/{main.ts,composition-root.ts,protocol.ts,heartbeat.ts,worker-pool/}   # (§5)
src/backend/main/supervisor/                         # supervisor y watchdogs (§5, §15.4)
src/frontend/features/execution/             # (§5)
# Subcarpetas para chunker/escritores/recuperación dentro de application/ o engine-host/: (propuesto)
```

## Seguimiento de complejidad

| Desviación | Por qué | Alternativa rechazada |
|---|---|---|
| Idempotencia por lote + `commit_uncertain` | Commits con respuesta perdida | Reintentar a ciegas duplica filas |
| Ledger `_dbm_batch_ledger` en el destino (NC-007.12) | Evidencia atómica de que el lote se confirmó; `lastKey` solo no alcanza | Confiar en conteos sin ledger: ambiguo con filas preexistentes. Se mantiene como respaldo solo en motores no transaccionales. Patrón: Strategy (ledger \| evidencia por digest) |
| Gobernadores adaptativos | Proteger producción | Parámetros fijos degradan sistemas vivos |
