# Especificación de Feature: Motor de migración

**Rama de feature**: `007-motor-de-migracion`
**Creada**: 2026-12-12 (revisada 2026-12-12 contra el original)
**Estado**: Borrador
**Entrada**: *DBMigrator — Especificación de Ejecución v5.1.0* (§4.7–4.8, §6.3, §9.1–9.11, §11.8, §15, §27.5 «Ejecución»; Fases 6–8, 11 y 12 de §18)

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 — Migrar datos con memoria constante (Prioridad: P1)

Como operador quiero migrar tablas de cualquier tamaño con memoria acotada y avance verificable, para que el volumen (de MB a PB) no dependa de la RAM del equipo.

**Por qué esta prioridad**: es el núcleo del producto.

**Prueba independiente**: migrar una tabla de 50 M de filas entre dos motores de prueba con memoria del proceso por debajo del límite configurado y conteo final igual.

**Escenarios de aceptación**:
1. **Dado** una tabla con PK, **cuando** el motor planifica, **entonces** divide en chunks por *keyset* y los procesa por pipeline (lectura → transformación → escritura) con *backpressure*.
2. **Dado** un Run en ejecución, **cuando** consulto el uso de memoria, **entonces** no crece con el tamaño de la tabla (O(1)).
3. **Dado** una tabla sin PK, **cuando** se planifica, **entonces** se advierte que no es reanudable y, según §9.7, el chunk/tabla se trunca y se recarga al reanudar (o se bloquea con un motivo claro; ver NC-008.4).

---

### Historia de usuario 1b — Preflight y simulación antes de escribir (Prioridad: P1)

Como operador quiero que el motor valide el entorno y simule el plan antes de tocar el destino, para detectar problemas sin consecuencias.

**Escenarios de aceptación**:
1. **Dado** un plan confirmado, **cuando** arranca el Run, **entonces** corre el preflight de §9.2 (espacio, permisos, colisiones de nombres/collations, versión de la app al reanudar, etc.) con reglas independientes y registradas.
2. **Dado** `isDryRun`, **cuando** se ejecuta, **entonces** corre preflight, baseline L0, DDL validado y `EXPLAIN` de las consultas sin escribir en el destino.
3. **Dado** «Medir velocidad» (`plan:measureSpeed`), **cuando** se usa, **entonces** informa MB/s de lectura y, si procede, de escritura para estimar la duración.

---

### Historia de usuario 2 — Pausar, reanudar y cancelar sin perder consistencia (Prioridad: P1)

Como operador quiero pausar, reanudar y cancelar, incluso tras un cierre inesperado, para no repetir horas de trabajo.

**Escenarios de aceptación**:
1. **Dado** un Run en curso, **cuando** pauso, **entonces** el motor completa o revierte el lote en curso y registra un checkpoint.
2. **Dado** un cierre inesperado, **cuando** reabro la app, **entonces** se ofrece reanudar desde el último checkpoint confirmado sin duplicar ni perder filas.
3. **Dado** un lote en `commit_uncertain`, **cuando** se reanuda, **entonces** se resuelve con la `idempotencyKey` del lote antes de continuar (reglas de evidencia en NC-007.12).
4. **Dado** un destino transaccional con ledger `_dbm_batch_ledger`, **cuando** se pierde la respuesta del `COMMIT`, **entonces** la reanudación consulta el ledger por `idempotency_key`: si la fila existe, el lote está confirmado y no se reenvía; si no existe, no se confirmó y solo entonces se reenvía (NC-007.12).
5. **Dado** un destino sin ledger (MyISAM, MongoDB sin réplica, dBase/FoxPro, etc.), **cuando** se reconcilia un lote incierto, **entonces** se comparan conteo y digest L1 del rango de claves del lote: coincide → confirmado; rango vacío en una tabla o *staging* creado por este Run → no confirmado; cualquier otro caso → `manual_intervention_required` (NC-007.12).
6. **Dado** un lote incierto, **cuando** corre la misma ejecución, **entonces** nunca se reenvía: el reenvío solo ocurre dentro de una reanudación que el operador inició explícitamente (NC-007.12).

---

### Historia de usuario 3 — Estrategias de escritura y staging-swap (Prioridad: P1)

Como operador quiero elegir cómo se escribe en el destino (`staging_swap`, `create`, `drop_and_create`, `truncate_and_load`, `append`, `upsert`; §11.4), para equilibrar seguridad, disponibilidad y velocidad.

**Escenarios de aceptación**:
1. **Dado** `staging_swap` (por defecto), **cuando** corre el Run, **entonces** se carga una tabla `_dbm_stage_<tabla>`, se valida y se intercambia por renombrado atómico (capability `atomicRename`), conservando `_dbm_old_<tabla>` hasta confirmar.
2. **Dado** un fallo antes del intercambio, **cuando** termina el Run, **entonces** el destino original queda intacto.
3. **Dado** `upsert`/`append`, **cuando** corre, **entonces** respeta la idempotencia por clave.

---

### Historia de usuario 4 — Control de carga y adaptación al entorno (Prioridad: P2)

Como DBA quiero que la migración se autolimite según la carga de origen y destino, para no degradar sistemas de producción.

**Escenarios de aceptación**:
1. **Dado** latencia o CPU creciente en el origen, **cuando** el *Load Governor* lo detecta, **entonces** reduce el paralelismo/tamaño de lote y lo registra (`throttle_decision`).
2. **Dado** presión de memoria, **cuando** se supera el umbral, **entonces** se reduce el *prefetch* y se pausa la lectura antes de agotar RAM.

---

### Historia de usuario 5 — Robustez ante fallos y contingencias (Prioridad: P1)

Como operador quiero que los fallos transitorios se reintenten y los permanentes se clasifiquen con claridad, para saber qué falló y qué hacer.

**Escenarios de aceptación**:
1. **Dado** un error transitorio (red, deadlock), **cuando** ocurre, **entonces** se reintenta con *backoff* y *circuit breaker*.
2. **Dado** un error permanente en una fila, **cuando** ocurre, **entonces** se aísla en `row_reject` según la política de errores.
3. **Dado** un corte de energía o suspensión del equipo, **cuando** se detecta, **entonces** se pausa de forma segura y se reanuda al volver.
4. **Dado** que el proceso motor deja de enviar heartbeat (cada 2 s) durante 30 s, **cuando** el supervisor lo detecta, **entonces** lo considera colgado, lo termina y reanuda desde el último checkpoint; como máximo 3 reinicios en 30 minutos (§15.4). Si había lotes en `sent_unacked` o sin `CommitState` final, el Run pasa a `commit_uncertain` y no se reanuda automáticamente (NC-007.14, NC-011.7).

---

### Historia de usuario 6 — Barra de progreso y ejecución visible (Prioridad: P2)

Como operador quiero ver avance, velocidad, ETA, fase y alertas durante la ejecución, para decidir si pausar o intervenir.

**Escenarios de aceptación**:
1. **Dado** un Run activo, **cuando** observo la pantalla, **entonces** veo fases, porcentaje ponderado, ETA estable y tablas con su estado, con actualizaciones ≤ 4/s.
2. **Dado** la fase final, **cuando** el reporte aún no se generó, **entonces** el progreso no muestra 100%.

---

### Historia de usuario 7 — Rollback y recuperación (Prioridad: P2)

Como operador quiero revertir una migración fallida o parcial, para dejar el destino en un estado conocido.

**Escenarios de aceptación**:
1. **Dado** una estrategia con staging, **cuando** pido rollback (`run:rollback` con su confirmación tipada), **entonces** se restauran las tablas `_dbm_old_<tabla>` y se limpia lo nuevo (§9.11, §15.6).
2. **Dado** un modo sin staging, **cuando** pido rollback, **entonces** se usa el backup previo si existe, o se informa lo que no es revertible.

### Casos límite

- Tablas sin PK, con PK compuesta, con PK no ordenable (UUID aleatorio, texto con collation).
- Tablas gigantes (> 10⁹ filas), LOBs grandes, columnas con valores nulos.
- Cambios concurrentes en el origen durante la lectura.
- Destino sin espacio, cuota excedida, bloqueos largos.
- FKs de otras tablas que apuntan a la tabla reemplazada durante el *swap*.

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El motor DEBE implementar la interfaz `MigrationEngine` (iniciar, pausar, reanudar, cancelar, estado, eventos). [§9.1]
- **FR-002**: El Run DEBE seguir una máquina de estados con transiciones registradas antes de sus efectos. [§4.7, §6.3]
- **FR-003**: El pipeline DEBE operar por chunks *keyset* con *backpressure*, memoria O(1) y paralelismo configurable con `worker_threads`. [§9.2–9.3]
- **FR-004**: El motor DEBE soportar las estrategias de escritura de §11.4/§11.6 (`staging_swap` por defecto, `create`, `drop_and_create`, `truncate_and_load`, `append`, `upsert`) y el modo *hot path* de §9.5 (*passthrough* entre motores iguales). [§9.5, §11.4, §11.6, §22.5]
- **FR-005**: El motor DEBE ofrecer idempotencia por lote con `idempotencyKey` y resolver `commit_uncertain` en la recuperación. [§9.10]
- **FR-006**: El motor DEBE soportar pausa/reanudación/cancelación con checkpoints. [§9.11]
- **FR-007**: El *Load Governor* (§22.2) y el control de memoria del pipeline (§9.3) DEBEN adaptar paralelismo y tamaño de lote y registrar sus decisiones (`throttle_decision`). [§9.3, §22.2]
- **FR-008**: El motor DEBE cumplir los objetivos de rendimiento de §9.8 en el entorno de benchmark definido. [§9.8]
- **FR-009**: La robustez DEBE cumplir §15 (clasificación de errores, reintentos, *circuit breaker*, supervisor y *watchdogs* con heartbeat, apagado seguro, energía/suspensión, contingencias). [§15.1–15.5, §9.7]
- **FR-010**: Rollback y recuperación DEBEN cumplir §15.6 y §9.11. [§15.6]
- **FR-011**: La pantalla de ejecución DEBE mostrar el progreso por fases con pesos, ETA estable y alertas. [§11.8]
- **FR-012**: `run:start` DEBE revalidar plan, confirmaciones y frase tipada, y rechazar con `PLAN_CHANGED` si el hash del preview recalculado difiere. [§4.8, §12.1]
- **FR-013**: El motor DEBE ejecutar preflight y *dry-run* según §9.2, y exponer `plan:measureSpeed`. [§9.2, §12.1, §11.7]
- **FR-014** *(añadido: ANALISIS-DE-BRECHAS 1.1)*: Antes de escribir, el Run DEBE tomar un **bloqueo exclusivo en el destino** con el puerto `TargetLock` del plugin (feature 004, FR-011): *advisory lock* de sesión en PostgreSQL, `sp_getapplock` en SQL Server, `GET_LOCK` en MySQL/MariaDB y, donde no exista, una tabla de control `dbmigrator_run_lock` con `runId`, equipo, usuario y latido. Si otro Run (de este u otro equipo) tiene el bloqueo, el preflight falla con `TARGET_LOCKED`, mostrando quién lo tiene y desde cuándo. El bloqueo se mantiene durante todo el Run, se renueva con el latido, se libera al terminar o cancelar y se recupera al reanudar. Un bloqueo de tabla de control sin latido por más de 10 min puede liberarse solo con confirmación explícita.
- **FR-015** *(añadido: ANALISIS-DE-BRECHAS 1.2)*: Cada tabla del plan DEBE guardar una **huella de esquema** (concreta la «huella del esquema origen» que §9.2 ya calcula en el Preflight: hash del resultado normalizado de la introspección: columnas, tipos, nulabilidad, PK, índices únicos y *collation*). Se recalcula antes de empezar cada tabla, al reanudar y, en tablas largas, cada N chunks (opción, por defecto 50). Si cambió, la tabla se detiene con `SOURCE_SCHEMA_CHANGED` mostrando la diferencia; nunca se sigue con el plan viejo. El Run continúa con las demás tablas si la política de errores lo permite.
- **FR-016** *(añadido: ANALISIS-DE-BRECHAS 1.5)*: Además del escenario de §9.8 (PG→PG), los *benchmarks* nocturnos DEBEN medir, sobre el mismo hardware de referencia (NC-007.9): SQL Server 2008 → PostgreSQL por la ruta mixta y por bombeo directo (feature 011, T024), una tabla ancha (≥ 100 columnas) y una con LOB. Las metas de estas rutas se fijan en NC-007.11; una regresión mayor al 10 % contra la línea base hace fallar el *nightly*.

- **FR-017** *(añadido: cierre de brecha, NC-007.12)*: La reconciliación de lotes `commit_uncertain` DEBE usar el **ledger** `_dbm_batch_ledger` cuando el motor destino y la estrategia escriban de forma transaccional, y el respaldo por conteo y digest L1 del rango cuando no. El ledger se inserta **en la misma transacción** que las filas del lote, es un objeto auxiliar creado y trazado por el Run (aparece en Revisión y, con el perfil «Seguro para producción», en la confirmación) y sus filas del Run se eliminan al final solo si no quedó ningún lote incierto y la validación terminó; la tabla la borra `dropOldTables` cuando queda vacía (NC-007.16) (ajustado 2026-12-21, tercera auditoría, H-38). «Reprocesar» un lote significa reenviarlo **solo** tras evidencia de que no se confirmó y **solo** dentro de una reanudación iniciada por el operador; nunca dentro de la misma ejecución. [§9.10]

- **FR-018** *(añadido: pedido de Gerardo, 2026-12-20; 015 FR-043, ADR-0026)*: El protocolo de lote con ledger DEBE tener un **modelo `tla-ts`** en `src/backend/tla-tsTest/` (`batch-ledger.tla.ts`) que recorra todos los intercalados entre el escritor, el sidecar, el `COMMIT`, la caída del proceso y la reanudación, y que verifique estos invariantes: (a) **ninguna fila perdida ni duplicada** tras una caída en cualquier punto, con reanudación iniciada por el operador (FR-005, FR-006, FR-017, SC-002); (b) un lote `commit_uncertain` **nunca se reenvía** dentro de la misma ejecución (NC-007.12, NC-007.14); (c) la **intención se registra antes del efecto** (FR-002, Art. VI). Vivacidad: con reanudación explícita del operador, el Run llega a un estado terminal. Se usa porque el protocolo tiene fallas parciales y reanudación, y ningún caso de ejemplo recorre todos los puntos de corte. Los resultados los evalúan los agentes según 015 FR-043.

- **Notas de cruce** *(ampliado: features 016, 017 y 018, 2026-12-19; no reescriben los requisitos de arriba)*: (a) la feature 016 agrega los estados `scheduled` (`confirmed → scheduled → preflight`, `scheduled → cancelled`) y `missed` (`scheduled → missed`) a la máquina de NC-007.1 y el iniciador `initiator = cli`; (b) la feature 017 agrega la estrategia de escritura `delta_apply` (upsert y borrado por clave con el ledger de NC-007.12) y Runs encadenados (`baseRunId`, `previousRunId`); (c) la feature 018 agrega el estimador de tiempo y volumen al preflight de FR-013, calibrado con la duración real de cada Run al cerrar. Ver `documentation/specs/016-cli-programacion-y-plantillas/`, `documentation/specs/017-migracion-incremental/` y `documentation/specs/018-comparador-y-estimador/`.

### Entidades clave

- **Run, RunStatus, RunPhase, TableRun, Chunk, ChunkAttempt, Batch**, **BatchLedger** (`_dbm_batch_ledger`)
- **WriteStrategy** (`staging_swap`, `create`, `drop_and_create`, `truncate_and_load`, `append`, `upsert`)
- **GovernorDecision**, **Checkpoint**

## Criterios de éxito *(obligatorio)*

- **SC-001**: Memoria del proceso constante al migrar 10× más filas (test de caos/bench). [§9.8, AC Fase 6]
- **SC-002**: Tras SIGKILL en cualquier punto del pipeline, la reanudación produce el mismo resultado final que una ejecución sin cortes (conteos y hashes iguales). [AC Fases 6–7]
- **SC-003**: Un fallo antes del intercambio deja el destino original intacto (test de caos). [§9.5]
- **SC-004**: Los objetivos de rendimiento de §9.8 se cumplen en el benchmark de referencia.

## Supuestos

- Un Run migra de un origen a un destino por vez (multi-nodo se pospone a v2).
- Los motores aportan primitivas de snapshot/lectura consistente según sus *capabilities*.

## Aclaraciones (todas resueltas)

- [RESUELTO 2026-12-12: NC-007.1 — Se mantienen los 23 estados de §6.3. Transiciones (todas validadas en `src/backend/domain/run/`; cualquier otra es error de programación):
`draft ⇄ validated ⇄ confirmed → preflight`; `preflight → ready_to_run | failed | cancelled`; `ready_to_run → running | cancelled`; `running ⇄ throttled`; `running|throttled ⇄ paused`; `running|throttled|paused → cancelling → cancelled`; `running|throttled → commit_uncertain`; `commit_uncertain → resuming` (evidencia suficiente) `| manual_intervention_required`; tras una caída, `running|throttled|paused|validating|cancelling|resuming → recovery_required`; `recovery_required → resuming | commit_uncertain | failed`; `failed|cancelled → resuming → running | failed`; `running → validating → completed | completed_with_warnings | failed`; `completed|completed_with_warnings|failed|cancelled → rollback_pending` (solo si la estrategia admite rollback, §9.11); `rollback_pending → rolling_back |` estado previo; `rolling_back → rolled_back | rollback_failed`; `rollback_failed → rolling_back | manual_intervention_required`; `manual_intervention_required → resuming | failed` (con evidencia registrada y confirmación tipada).
`TERMINAL_STATUSES` significa «sin trabajo en curso»: de un terminal solo se sale por un comando explícito del usuario (reanudar, revertir), nunca automáticamente. `recovery_required` lo asigna el supervisor al arrancar, cuando encuentra un Run no terminal sin proceso vivo.]
- [RESUELTO 2026-12-12: NC-007.2 — *(Derivada de NC-007.1.)* Es el mismo concepto en dos niveles: un **lote** queda `commit_uncertain` cuando se perdió la respuesta del commit; el **Run** pasa a `commit_uncertain` cuando al menos un lote lo está y la reconciliación automática por `idempotencyKey`/*digest* (§9.10) no lo resolvió. El Run sale de ese estado solo cuando todos sus lotes inciertos tienen evidencia (→ `resuming`) o el operador interviene (→ `manual_intervention_required`).]
- [RESUELTO 2026-12-12: NC-007.3 — `PhaseCode` = los 11 pasos de §9.2 más el agregado por NC-007.4 (12 en total): `preflight`, `baseline`, `backup`, `schema`, `chunk_planning`, `data`, `constraints_indexes`, `sequences`, `cutover`, `programmable_objects`, `validation`, `finalization`. Pesos: los de §11.8.1; `backup` pesa 5 cuando aplica (se descuentan de Datos) y 0 si no; `chunk_planning` pesa 0 (es perezosa y se muestra dentro de Datos). La tira de fases muestra «Backup» solo cuando aplica. `phase_type` (002) se llena con estos códigos.]
- [RESUELTO 2026-12-12 (opción recomendada): NC-007.4 — Nuevo `PhaseCode` **`programmable_objects`**, después de `cutover` (para que los objetos referencien los nombres definitivos) y antes de `validation`; peso 1, descontado de Datos. Quedan 12 códigos de fase. En la Fase 10 de implementación (NC-007.10).]
- [RESUELTO 2026-12-12: NC-007.5 — Reglas de staging-swap: (1) **Nombres**: índices y constraints del staging se crean con nombre temporal `_dbm_s_<hash>` y se renombran al definitivo después del swap. (2) **FKs entrantes** de tablas fuera del plan: se quitan antes del swap y se recrean después apuntando a la tabla nueva (PostgreSQL: `NOT VALID` + `VALIDATE`; SQL Server: `NOCHECK` + `CHECK`); si el usuario no lo autoriza, staging-swap se bloquea para esa tabla. (3) **Vistas y funciones dependientes**: en PostgreSQL quedan atadas por OID a la tabla vieja, así que se recrean desde su DDL tras el swap; en SQL Server se resuelven por nombre y siguen solas, pero las `WITH SCHEMABINDING` bloquean el swap; si no se pueden recrear, bloqueo en preflight. (4) **Permisos**: se copian los `GRANT` de la tabla vieja a la nueva antes del swap. (5) **Identity y secuencias**: se resincronizan en la tabla nueva; las secuencias de la vieja quedan con ella. (6) Todo cambio queda en `ddl_statement` y en el reporte. Usa los puertos `AtomicRenamer`, `ProgrammableObjects` y `objectDependencies` (004).]
- [RESUELTO 2026-12-12: NC-007.6 — Backup previo a estrategias destructivas: **copia dentro de la misma base** de cada tabla afectada (`_dbm_bak_<tabla>`, por `CREATE TABLE … AS`/`SELECT … INTO` según el motor), verificada por conteo y *digest* (008) antes de seguir; el preflight comprueba espacio para la copia. **Además, opcional** si el usuario tiene permisos: respaldo nativo (SQL Server `BACKUP DATABASE … WITH COPY_ONLY`; Oracle punto de restauración garantizado; PostgreSQL y MySQL no tienen respaldo nativo por SQL, así que solo la copia en la base). Las copias `_dbm_bak_*` se listan en Resultados con acción de borrado confirmado (como `_dbm_old_*`). Se implementa con el puerto `BackupProvider` (004).]
- [RESUELTO 2026-12-12: NC-007.7 — Regla: ninguna fase depende de una posterior. Orden resultante: 6 pipeline → **7 producción** (Load Governor, consistencia, staging-swap, backup; antes Fase 8) → **8 robustez y rollback** (antes Fase 7). Los tests de contrato de *upsert* se mueven a la Fase 11, junto con su implementación.]
- [RESUELTO 2026-12-12: NC-007.8 — Son dos dimensiones. `mode` (`schema_only | data_only | schema_and_data`) es el **alcance**; la estrategia de escritura es el **cómo**. La tabla de §9.11 se lee por estrategia; el alcance la recorta: con `schema_only` solo se revierte el DDL creado por el Run (si el motor lo permite); con `data_only` se aplica la fila de la estrategia efectiva.]
- [RESUELTO 2026-12-12: NC-007.9 — Hardware de referencia: **equipo de la app** con 4 núcleos, 16 GB de RAM y SSD; **servidores de base de datos en otra máquina** con 8 vCPU, 32 GB de RAM y NVMe; red local de 1 Gbps. El *runner* de los *benchmarks* nocturnos replica esta topología (dos máquinas). Las metas de §9.8 y de NC-007.11 se miden ahí.]
- [RESUELTO 2026-12-12: NC-007.10 — Asignación: túnel SSH e importar/exportar perfiles → Fase 3 (conexiones); rotación del TraceStore → Fase 2; objetos programáticos → Fase 10, después de constraints e índices (el paso del pipeline lo define NC-007.4); TraceStore externo → Fase 14 (v2, ver NC-002.10).]
- [RESUELTO 2026-12-12: NC-007.11 — Metas **provisorias** (sobre el hardware de NC-007.9): SQL Server 2008 → PostgreSQL ≥ 30 k filas/s en tabla estrecha; tabla ancha (≥ 100 columnas) ≥ 10 k filas/s; tablas con LOB ≥ 50 MB/s; memoria de `engine` y del sidecar Go ≤ presupuesto + 150 MB cada uno. Se revisan con la primera medición de T024 (011) y el cambio se registra en `documentation/DECISIONS.md`.]
- [RESUELTO 2026-12-19: NC-007.12 — *(Gerardo, opción recomendada. Se numera 007.12 porque 007.5 ya es la de staging-swap. Define la «tabla de control del destino» que menciona §9.10 en `implementation-details/recuperacion-idempotencia-y-rollback.md`, texto congelado.)* **Ledger**: la tabla de control es `_dbm_batch_ledger` (nombre corregido por NC-007.16; antes `dbm_batch_ledger`), creada por el Run en el esquema destino, con nombre fijo e identificadores por `quoteIdent`. Columnas: `idempotency_key` (PK, texto), `run_id`, `table_plan_id`, `chunk_id`, `batch_ordinal`, `row_count`, `source_range_digest`, `committed_at` (hora del servidor). Se inserta en la **misma transacción** que las filas del lote. **Cuándo se usa**: solo si motor y estrategia escriben transaccionalmente (PostgreSQL, SQL Server, Oracle, MySQL/MariaDB InnoDB, SQLite, MongoDB con *replica set*). **Visibilidad**: es un objeto creado y trazado por el Run; Revisión lo lista como «objeto auxiliar en el destino» y el perfil «Seguro para producción» lo muestra explícitamente en la confirmación. Las filas del Run se eliminan al final solo si no queda ningún lote incierto y la validación terminó; si no, se conservan como evidencia; la tabla la borra `dropOldTables` cuando queda vacía (NC-007.16) (ajustado 2026-12-21, tercera auditoría, H-38). **Sin ledger** (motor no transaccional: MyISAM, MongoDB *standalone*, dBase/FoxPro, etc., o ledger imposible): la evidencia es conteo de filas + digest L1 del rango de claves del lote en el destino, comparados con `rowCountExpected`/`sourceRangeDigest`. Coincide → confirmado. Rango vacío **y** la estrategia escribe en una tabla o *staging* creado por este Run → no confirmado. Cualquier otro caso → `manual_intervention_required`. Tablas sin clave (NC-008.4) → siempre `manual_intervention_required` (o recarga completa al reanudar, según NC-008.4). **«Reprocesa»** = reenviar el lote **solo** después de que la evidencia pruebe que no se confirmó, y **solo** dentro de una reanudación que el operador inició explícitamente (reanudar es una acción humana, por eso no cuenta como reintento automático); nunca se reenvía dentro de la misma ejecución. Pruebas por motor, incluida la inyección de fallas entre `COMMIT` enviado y respuesta: T028–T033. **Quién escribe el ledger** (reauditoría 2026-12-19, hallazgo 1): el sidecar lo escribe mecánicamente dentro de la misma transacción que las filas, con la sentencia parametrizada `ledger_write` que arma `engine`; el contrato del protocolo y el estado `CommitState` están en NC-011.7.]
- [RESUELTO 2026-12-19 (opción recomendada, reauditoría, hallazgo 2): NC-007.13 — **«Estrategia destructiva»**: toda estrategia que **borra, vacía o sobrescribe** filas existentes del destino: `truncate_and_load`, `drop_create` (`drop_and_create`), `upsert` (sobrescribe) y `staging_swap` (reemplaza la tabla; su backup `_dbm_bak_*` es inherente a la estrategia). `append` **no** es destructiva. Una destructiva exige lo de 009 FR-003 (backup verificado o `staging_swap`) en producción; sobre un destino existente (`targetMode: existing`) rige además NC-019.12. Esta definición es la que usan 006, 009 y 019.]
- [RESUELTO 2026-12-19 (opción recomendada, reauditoría, hallazgos 3 y 4): NC-007.14 — **Dos retoques a la máquina de estados de NC-007.1.** (1) Se agrega la transición **`cancelling → commit_uncertain`**: una parada o cancelación que encuentra un lote en `sent_unacked` (`CommitState`, NC-011.7) deja el Run incierto en vez de `cancelled`. (2) **Ninguna reanudación automática** (`autoResume`, reanudación al abrir la ventana de 009 T009, programación de 016, cadenas de 017) aplica a un Run en `commit_uncertain`, `recovery_required` o `manual_intervention_required`. Esos estados se reanudan **solo por una persona**: en la UI con confirmación tipada, o en la CLI con TTY interactiva, escribiendo el id del Run y la contraseña maestra tipeada en la TTY. Reanudar desde `paused` en producción reutiliza la aprobación solo si el hash del plan y la huella del destino coinciden y la aprobación no venció. Concuerda con NC-006.7, NC-009.7 y NC-016.14. T001 (grafo) y T004 (`RunStateMachine`) incluyen la transición nueva.]
- [RESUELTO 2026-12-19 (opción recomendada, reauditoría, hallazgos 5 y 6): NC-007.15 — **Escritura transaccional por motor** (la capability `transactionalWrites` es de NC-004.11 y el estado de lote `partial`, de NC-002.12). **`per_batch`**: PostgreSQL, SQL Server, Oracle (todas las versiones), MySQL/MariaDB con InnoDB, SQLite, Db2, Informix con base con log, SAP ASE, SAP HANA, Firebird, Teradata (BT/ET), MongoDB con *replica set*, y las variantes en la nube como su motor base. **`none`**: MySQL MyISAM/Aria, Informix sin log, Access, dBase/FoxPro, MongoDB *standalone* y Excel. El `BatchReconciler` (Strategy, T030) elige por esa capability, no por nombre de motor. **Reglas por motor**: (a) **Excel como destino** escribe un archivo temporal y lo renombra al final: el archivo entero es la unidad, y si queda incierto se rehace el archivo. (b) **MongoDB con *replica set***: el lote está acotado por las constantes `MONGO_TXN_MAX_BYTES` (16 MiB menos un margen) y `MONGO_TXN_MAX_MS` (por debajo de los 60 s del servidor). (c) **Reanudar un lote `partial` o incierto en un motor `none`**: borrar por clave las filas del rango del lote y recargarlo (reemplazo idempotente por clave), **solo** si la tabla tiene PK o clave única; sin clave → `manual_intervention_required`. (d) **El ledger exige una tabla transaccional** (MySQL: `ENGINE=InnoDB`); si no lo es, el destino se trata como `none`, y la capability se evalúa **por tabla** donde el motor lo decide por tabla.]
- [RESUELTO 2026-12-19 (opción recomendada, reauditoría, hallazgos 20, 21 y 22): NC-007.16 — **Ledger y respaldo sin ledger.** (1) **Nombre**: el ledger se llama **`_dbm_batch_ledger`** (prefijo de los objetos auxiliares `_dbm_*`); si ya existe, se **reutiliza** (las filas se distinguen por `run_id`). `results:dropOldTables` (002) borra las filas de los Runs fuera de retención y la tabla cuando queda vacía. Como los demás objetos auxiliares, queda exceptuado de la regla de FR-014 de la feature 019 (no es una tabla del plan). (2) **Respaldo sin ledger** (motores `none` o ledger imposible): se verifica por el **conjunto de claves** del lote (consulta por lista de claves, en trozos) cuando las colaciones de origen y destino **difieren**; por rango solo cuando las colaciones son compatibles, y con los límites del origen. (3) **Permiso**: el preflight verifica que el usuario del destino pueda crear `_dbm_batch_ledger` o escribir en uno existente. Sin ese permiso: en no-producción, advertencia y aceptación explícita («sin ledger, los lotes inciertos pasan a intervención manual»); en **producción bloquea**, y la app exporta el DDL del ledger para que lo cree el DBA.]
- [RESUELTO 2026-12-19 (opción recomendada, reauditoría, hallazgo 14): NC-007.17 — **Destino existente** (`targetMode: existing`, feature 019). Para las **tablas emparejadas** se saltean las fases `schema`, `constraints_indexes`, `sequences` y `programmable_objects`, y **no** se resincronizan identity ni secuencias (NC-007.5 punto 5 no aplica a esas tablas). Lo que se escribe es solo dato, bajo las reglas de la estrategia elegida (NC-007.13) y de NC-019.12. La validación de ese caso: NC-008.8. La 006 muestra el modo en el paso de mapeo y en la Revisión (NC-006.8).]
- [RESUELTO 2026-12-20 (opción más segura y simple elegida por el agente; ratificada por Gerardo el 2026-12-26): NC-007.18 — **Alcance del modelo `tla-ts` del ledger** (FR-018). Se modela un solo motor transaccional abstracto (la *capability* `transactionalWrites: per_batch`, NC-004.11), con 2 a 3 lotes, un proceso de escritura, un sidecar y una caída que puede ocurrir **antes del `COMMIT`, con el `COMMIT` enviado sin respuesta, o después de la respuesta**. El respaldo sin ledger (motores `none`, NC-007.15) queda **fuera** del modelo: lo cubren los tests de T031 y T032. Dominios acotados con tipos literales. El modelo no importa código de la app. Si el modelo y NC-007.12 divergen, manda NC-007.12 y se corrige el modelo.]
- [RESUELTO 2026-12-21 (opción recomendada, tercera auditoría, hallazgo H-11; pendiente de ratificar por Gerardo): NC-007.19 — **Huella del destino y tablas preexistentes** (`targetMode: existing`, feature 019). (1) Cada tabla emparejada guarda una **huella del destino** (hash de la introspección normalizada: columnas, tipos, nulabilidad, PK, índices únicos y *collation*), calculada al confirmar el plan y recalculada antes de empezar la tabla y al reanudar. (2) Si difiere, esa tabla se detiene con `TARGET_SCHEMA_CHANGED` mostrando la diferencia (análogo de `SOURCE_SCHEMA_CHANGED`, FR-015); el Run sigue con las demás si la política de errores lo permite. (3) En `run:start`, un cambio de la huella del destino hace rechazar con `PLAN_CHANGED` (motivo `target_schema_changed`, FR-012). (4) **Caso 5 de NC-007.12 enmendado**: en una tabla preexistente (no creada por este Run), un rango vacío **no** prueba «no confirmado» y el lote pasa a `manual_intervention_required`; vale como «no confirmado» solo en tablas o *staging* creados por el Run. Las estrategias admitidas en modo `existing` están en NC-006.8.]
