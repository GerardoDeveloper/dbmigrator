# Tareas: Migración incremental

**Entrada**: `spec.md`, `plan.md` · **Orden de la Etapa 12**: 018 → 019 → 016 → 017 · **Prerrequisitos** (según `documentation/ROADMAP.md`, Etapa 12): Etapas 5 y 6 cerradas (006, 007, 008, 009 y la UI), y el **comparador de la feature 018** (se usa para los borrados). El modo `log` de cada motor se entrega cuando ese motor ya existe. Marco de decisión de la 011 vigente.
**Etapa del ROADMAP**: la **12**, todas las tareas (cuarta y última feature: 018 → 019 → 016 → 017).

## Fase 0: Decisiones y ADR por motor
- [ ] T001 Registrar NC-017.1 a NC-017.11 (resueltas, pendientes de ratificar; NC-017.9 y NC-017.10 vienen de la reauditoría del 2026-12-19 y NC-017.11, del modelo `tla-ts` del 2026-12-20) en `documentation/DECISIONS.md`.
- [ ] T002 [P] ADR de driver `documentation/adr/drivers/sqlserver-change-tracking.md`: lector de CT/CDC con los gates de la 011 (hipótesis: driver Go del motor).
- [ ] T003 [P] ADR de driver `documentation/adr/drivers/mysql-binlog.md` para MySQL/MariaDB (hipótesis: Go).
- [ ] T004 [P] ADR de driver `documentation/adr/drivers/oracle-logminer.md` (según el driver del motor; confirmar qué hace en la sesión del origen, ver «Contradicciones» del spec).
- [ ] T005 Documentar qué ofrece `watermark` por motor (tipo de marca, margen mínimo) para la *capability* `incrementalCapture`.

**Salida**: ADR aceptados y matriz de `watermark` por motor; sin código de lectores de log antes de su ADR.

## Fase 1: Cadena con `watermark` (US1, P1)
- [ ] T006 [P] Dominio `SyncChain`, `DeltaRun`, `ChangePosition` y sus transiciones (la tabla de estados de NC-017.15, sin «continuar de todas formas»), con pruebas de propiedades.
- [ ] T007 [P] Puerto `ChangeSource` y tipos; esquemas Zod de `ChangePosition` (cadena opaca, sin `Number`).
- [ ] T008 *Capability* `incrementalCapture` en el contrato de plugins (004) y *contract tests*.
- [ ] T009 `WatermarkChangeSource` con margen de solapamiento y marca tomada del servidor de origen; límite superior `hi` fijado al empezar el delta, lectura `lo < marca <= hi`, relectura de la ventana de solapamiento con deduplicación por upsert; solo columnas que cambian en cada UPDATE (`appendOnly` declarado para las numéricas crecientes); `timestamp` sin zona rechazado en el preflight salvo que se declare UTC (NC-017.9). En el último delta del corte, `hi` sin restar el margen, tras verificar que no hay transacciones abiertas (o esperar un margen completo si no hay permiso para verlo) (NC-017.12).
- [ ] T010 Estrategia `delta_apply` (upsert + borrado por clave) en lotes idempotentes con el ledger `_dbm_batch_ledger` de NC-007.12 y NC-007.16 y claves con `chainId` y secuencia (NC-017.7); el preflight rechaza tablas destino con `transactionalWrites: none`; en un lote de borrados, `row_count` = filas borradas y el digest es sobre las claves borradas (NC-017.10). Es destructiva: en producción exige el backup verificado posterior a la carga base y anterior al primer delta, y cada delta comprueba que sigue existiendo (NC-017.14). Depende de 001 T059.
- [ ] T011 Persistir la cadena y las posiciones en el TraceStore con HMAC (solo `core` escribe en `trace.db`).
- [ ] T012 El Run base toma la posición inicial antes de leer la primera fila (FR-009).
- [ ] T013 `SyncChainService`: preflight del delta con bloqueo (007 FR-014), huella de esquema (007 FR-015), Load Governor y ventanas de 009.
- [ ] T014 Revisión: modo y margen por tabla, aviso de tablas sin clave, texto «el origen no se modifica».
- [ ] T015 Pruebas en `test-hardened` con inyección de fallas en cada punto de un delta (lectura, lote, `COMMIT`, ledger, fin).
- [ ] T016 Prueba de propiedades: base + deltas = estado final de una carga completa (L1/L2).
- [ ] T017 Prueba de solo lectura: un usuario del origen sin permisos de escritura ni DDL; cualquier sentencia de escritura o DDL hace fallar la prueba.

- [ ] T042 Modelo `src/backend/tla-tsTest/incremental-watermark.tla.ts` (015 FR-043, FR-025, NC-017.11; pedido de Gerardo, 2026-12-20): escritor del origen con transacciones largas, carga base, deltas con `hi` y ventana de solapamiento, caídas entre deltas y el último delta del corte con `hi` sin margen (NC-017.12); invariantes de FR-025 (posición monótona, sin huecos, sin duplicados, caída sin retroceso ni salto), cada una con TSDoc que cita su FR/NC. Corre con `make test-tla`; los agentes evalúan el resultado según 015 FR-043 (un contraejemplo corrige el diseño o el código y después el modelo, nunca la propiedad). **Depende de 015 T034 y de T009 y T010** (el algoritmo y la estrategia que modela). Se corre antes de T015 y T016. **Salida**: `make test-tla` en verde con el modelo y su extracto real en `documentation/PROGRESS.md`.

**Salida**: historia 1 demostrada; SC-001, SC-002, SC-004.

## Fase 2: Borrados en `watermark` (US2, P1)
- [ ] T018 Integrar el comparador de 018: digests por chunk y Merkle por rango de clave entre origen y destino.
- [ ] T019 Traer claves de ambos lados solo en los chunks distintos y aplicar borrados por clave con memoria acotada.
- [ ] T020 Tablas sin clave: recarga completa por delta, siempre con `staging_swap` (NC-017.14) y con su puerta de validación (007 NC-007.21), y aviso en Revisión (NC-017.3). Si el destino no admite `staging_swap` para una tabla sin clave, el preflight la deja fuera de la cadena con un mensaje claro (se migra con un Run completo aparte), con su test (NC-017.14).
- [ ] T021 Pruebas: borrados detectados, memoria constante al multiplicar la tabla por 10 (SC-005), tabla sin clave.

**Salida**: historia 2 demostrada; SC-005.

## Fase 3: Corte (US4, P1)
- [ ] T022 Confirmación tipada del congelamiento (NC-003.1) y casilla de 009; sin Enter ni un clic.
- [ ] T023 Último delta (`hi` según NC-017.12, con prueba de una transacción abierta y de un usuario sin permiso para verlas) y validación completa L1/L2 de 008 sobre todas las tablas; `completed` solo sin diferencias, `completed_with_warnings` solo con diferencias `LOSSY` explicadas y `failed` en el resto (NC-017.4, NC-017.15).
- [ ] T024 Sección de cadena y corte en el runbook de 009 FR-012.
- [ ] T025 Pruebas: corte con diferencia sembrada nunca queda `completed` (SC-003).

**Salida**: historia 4 demostrada; SC-003.

## Fase 4: Deriva y cambios de esquema (US5, P1)
- [ ] T026 Detección de `TARGET_DRIFT` por huella de esquema y digests entre deltas: digests esperados por chunk, con la clave HMAC de la cadena, guardados en la App DB por un Repository después de cada delta; comparados con el destino antes de aplicar en todo chunk que el delta toque y en todo chunk que el comparador marque distinto (en `watermark`, todos), y verificación completa en el corte (NC-017.10, NC-017.13).
- [ ] T027 `SOURCE_SCHEMA_CHANGED` entre deltas: detener la tabla (007 FR-015).
- [ ] T028 Flujo de decisión: cancelar o nueva carga base; sin «continuar de todas formas».
- [ ] T029 Pruebas de deriva y de cambio de esquema.

**Salida**: historia 5 demostrada.

## Fase 5: Modo `log` (US3, P2) — por motor, cuando el motor existe
- [ ] T030 Verificador de configuración en el preflight y generador del script para el DBA (nunca se ejecuta).
- [ ] T031 `LogChangeSource` genérico y registro por *capabilities*.
- [ ] T032 [P] Lector de SQL Server: Change Tracking y CDC (solo `SELECT`), según T002.
- [ ] T033 [P] Lector de MySQL/MariaDB: binlog `ROW` por protocolo de réplica, según T003.
- [ ] T034 [P] Lector de Oracle: LogMiner con *supplemental logging* ya activo, según T004.
- [ ] T035 Detección de posición perdida (`CHAIN_POSITION_LOST`): binlog purgado, retención de CT vencida; exige nueva carga base (SC-006).
- [ ] T036 Pruebas por motor en `test-hardened`, incluido binlog rotado y retención vencida, con usuario de solo lectura.

**Salida**: historia 3 demostrada por motor; SC-006. PostgreSQL no ofrece `log` (NC-017.1).

## Fase 6: Reporte, UI e integración con 016
- [ ] T037 Reporte de la cadena (base, deltas, margen, borrados, corte) por el generador de 002.
- [ ] T038 UI del asistente de cadena con estados vacío/carga/error, WCAG 2.2 AA e i18n.
- [ ] T039 Programación recurrente de deltas y ejecución desde la CLI (016), con aprobación desatendida de alcance `chain` (016 NC-016.16, tope `MAX_CHAIN_APPROVAL_DAYS` = 30) si el destino es `production`; ninguna programación ni cadena reanuda un Run en `commit_uncertain`, `recovery_required` o `manual_intervention_required` (NC-016.14).
- [ ] T040 Ayuda por código de error nuevo (`TARGET_DRIFT`, `CHAIN_POSITION_LOST`) con test de CI (010 FR-010).
- [ ] T041 Actualizar `README.md` y la guía de uso con los comandos probados.

**Salida**: todos los SC verificados en `test-hardened`; hito de la Etapa 12.

## Dependencias
Fase 0 → Fase 1 → Fases 2, 3 y 4 → Fase 5 (por motor, cuando el motor existe) → Fase 6. El comparador de 018 debe estar listo antes de la Fase 2. Toda la feature es de la Etapa 12; T010 depende de 001 T059 y la clave por cadena usa el mecanismo de 008 T026.
