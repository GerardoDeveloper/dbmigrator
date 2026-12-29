# ADR-0031: Correcciones del segundo Analyze de Spec-kit

> Para quién: quien necesite saber qué cambió después del segundo Analyze (2026-12-29) en recuperación, *rollback*, validación e incremental, y por qué. Supone haber leído `.specify/memory/constitution.md` (Arts. I, IV y VII), `.specify/memory/supersede.md` y ADR-0030.

**Estado**: Propuesto (2026-12-29) · **Decisor**: Gerardo: «Si, aplica las correcciones necesarias y recomendadas». Las NC nuevas siguen **pendientes de ratificación una por una**. Constitución: pasa de 1.12.1 a **1.12.2** (parche).

## Contexto

Un segundo Analyze dio 48 hallazgos (ER-01 a ER-48) y algunos menores. Los más graves son de integridad: casos en los que un corte, una reanudación o un *rollback* podían borrar o pisar datos, o dar por probado algo que nada prueba. El resto son tareas sin dueño, orden de etapas incompleto y documentos que se contradicen.

Cada hallazgo traía una opción recomendada y Gerardo las aprobó. Este ADR junta las decisiones de integridad. El texto normativo vive en cada `spec.md`, en `supersede.md` y en la constitución.

## Opciones

1. **Corregir sin ADR.** Descartada: las reglas cruzan 007, 008, 011 y 017, y se perdería el porqué.
2. **Un ADR por tema.** Descartada: las decisiones están acopladas y repetirían el contexto.
3. **Un ADR resumen que apunta a cada NC.** Elegida, como en ADR-0025, ADR-0027 y ADR-0030.

## Decisión

### 1. Integridad en la recuperación y el rollback (007)

| NC | Decisión | Porqué | Alternativa descartada |
|---|---|---|---|
| 007.20 | Queda solo para la recuperación. «Creada por el Run» exige la intención en `ddl_statement` **y** su resultado confirmado. Con intención y sin resultado se resuelve por introspección; un nombre definitivo que ya existe tras un `CREATE TABLE` deja la tabla en `manual_intervention_required`. Índices, restricciones, objetos programáticos, `DROP` y renombrados del `cutover` tienen su regla por caso | Una intención sola no prueba quién creó la tabla | Dar por propia toda tabla con intención registrada |
| 007.25 | *Rollback* por estrategia. Antes de descartar o reemplazar una tabla se compara el conteo actual con `target_rows_final`; si cambió o falta, confirmación tipada. `append` sobre una tabla preexistente es siempre «no reversible». Si la tabla no existía antes del Run, con `drop_and_create`, `truncate_and_load`, `upsert` o `staging_swap` se borra la que creó el Run, con conteo y confirmación. El backup de una cadena cubre todas sus tablas, también las que no tienen clave. `captureBeforeImages` no se ofrece | Nada guarda qué claves insertó un `append` en una tabla ajena | Borrar por rango de PK; guardar imágenes previas |
| 007.26 | Los objetos auxiliares `_dbm_stage_`, `_dbm_old_` y `_dbm_bak_` terminan en 8 hexadecimales del hash del `runId`. El preflight bloquea si el nombre está ocupado | Dos Runs no pueden pisarse ni borrar el backup del otro | Nombre fijo y borrar lo que sobre |
| 007.27 | Estado por tabla (`run_table.status`). Una tabla en `manual_intervention_required` no frena a las demás. `rerunFailedTables` corre en el mismo Run | Así el Run conserva la autoría de lo que creó | Un Run nuevo para reprocesar |

### 2. Validación (008)

- **NC-008.11**: con `append` o `upsert` sobre una tabla preexistente se valida **al confirmar cada lote**, con las claves en memoria (O(lote)). Si hubo un corte y el origen ya no da el mismo `source_range_digest`, el lote queda «no verificable» y la tabla llega como mucho a `verified_with_warnings`.
  - Alternativa descartada: validar al final por conjunto de claves. Obligaba a guardar todas las claves.
- El lote guarda su rango (`range_start`, `range_end`) y el resultado (`validation_status`). Sin el rango no se puede releer el origen después de un corte. Los valores de clave van cifrados si `sensitiveData=true`.

### 3. Protocolo (011)

- **NC-011.7** (ajustada): en `CopyChunk`, `engine` no conoce `row_count` ni `digest` antes de leer. El sidecar completa esos dos parámetros de `ledger_write` antes del `COMMIT`. El bombeo directo exige ledger y excluye `append` y `upsert` sobre tablas preexistentes, y `delta_apply`, porque NC-008.11 necesita las claves en `engine`. En `CopyChunk`, `CommitState{committed}` devuelve `row_count` y `digest`: sin eso `engine` no podría registrar el lote `committed` con su digest.
  - Alternativa descartada: una lectura previa en `engine`. Cruzaría las filas a Node y anularía el bombeo directo.
- `WriteBatch` y `CopyChunk` suman `pre_write`: una sentencia parametrizada opcional, armada por `engine`, que el sidecar ejecuta en la misma transacción antes de las filas. Solo se usa para el borrado del rango en el primer lote de una re-migración **con ledger**; la fila del ledger de la generación nueva prueba que el borrado ocurrió.
  - Alternativa descartada: borrar siempre con un mensaje aparte. Con ledger, un corte entre el borrado y la carga dejaría el rango vacío sin prueba de qué pasó.
- **Sin ledger** (motor `none`, `supportsLedger: false` o ledger imposible) no se usa `pre_write`. El borrado va antes y aparte del primer lote, con su intención, y se confirma comprobando que el rango quedó vacío. Si se corta, se repite con la misma `generation`.
  - Alternativa descartada: `pre_write` también sin ledger. Si ese `COMMIT` se revertía y el rango del primer lote ya coincidía, se daba por confirmado y el resto del chunk quedaba con filas viejas.

### 4. Incremental (017)

- **NC-017.15** (ajustada): la cadena se declara antes de la carga base y empieza en `base_loading`. La salida de un bloqueo por deriva o posición perdida es una carga base nueva.
- **NC-017.16**: el límite superior de un delta depende del tipo de marca (fecha y hora, `rowversion` o numérica con `appendOnly`).
  - Alternativa descartada: el mismo margen para todas. Con una marca numérica, una transacción abierta puede confirmar un número menor al máximo ya visto.

### 5. Confirmación y destino (001, 006)

- **NC-006.4** y **NC-006.10** (ajustadas): el `confirmationId` queda atado al `previewHash` **y** a la identidad de origen y destino (motor, host, puerto, base y entorno). Los servidores siguen fuera del hash. Si cambian, `run:start` y `run:resume` rechazan con `PLAN_CHANGED`. Rotar la credencial no cambia la identidad.
  - Alternativa descartada: meter los servidores en el `previewHash`. Rompe que dos instalaciones produzcan el mismo hash (016 SC-008).

### 6. Otras decisiones del mismo lote

- **NC-016.20**: la programación (`active | cancelled | invalidated | finished`) se separa de la ocurrencia (un Run). `run cancel` cancela una ocurrencia; `schedule cancel`, la serie. Un cambio de identidad o de huella del destino invalida la programación (65). Los comandos de solo consulta arrancan `core` en modo lectura y, con un esquema distinto, salen con 60.
- **Estados y reanudación (007)**: con tablas en `manual_intervention_required`, el Run valida las sanas y genera el reporte antes de detenerse (`validating → manual_intervention_required`). Un `rolling_back` cortado por una caída pasa a `rollback_failed` y la persona reintenta. `rerunFailedTables` rechaza una tabla preexistente con `append` y lotes confirmados, porque duplicaría filas. Un segundo truncado cortado admite como conteo válido el confirmado de la generación anterior. Con el descarte de un chunk sin resultado, vale todo conteo entre «sin las filas de ese chunk» y «con las de la generación anterior». `resuming → manual_intervention_required` vale solo si no queda ninguna tabla que seguir ni validar. Un `DROP` cortado en un rollback deja el Run `rollback_failed`, y el reintento vuelve a contar y a confirmar. En `dropOldTables` se repite si el objeto todavía existe.
- **Destino existente (019 NC-019.15)**: una tabla `failed` por `TARGET_ROWS_CHANGED` antes del primer efecto se reprocesa con un `rowsBefore` nuevo y otra confirmación tipada. Al reanudar, una tabla sin efectos sigue comparando con `rowsBefore`. Sin clave, menos filas que las esperadas es `mismatch` y filas de más, `verified_with_warnings`.
- **Cadenas (017)**: la base pasa a `active` también con deriva del origen (L7) o columnas no verificables aceptadas, además de `LOSSY`. En el corte la deriva del origen no se admite. Se suman `paused → blocked_uncertain`, `cutover → base_loading` y `active → base_loading` por decisión ante `SOURCE_SCHEMA_CHANGED`. El rollback se ofrece con deltas aplicados y sin Run en curso, nunca desde `base_loading`; desde `paused` o `blocked_uncertain` exige cerrar antes el Run del delta. Una cadena `failed` en el corte conserva su backup y ofrece rollback hasta que la persona lo descarte; sigue `failed`. Con `appendOnly` y tabla vacía, un `MAX` nulo vale «menos infinito». Un delta `failed` o `cancelled` con efectos frena a los siguientes. Al abortar un corte, el Run del último delta se cierra (`failed` o `cancelled`). `appendOnly` exige números asignados en orden. El borrado del `_dbm_old_*` anterior se autoriza al confirmar la cadena.
- **Estimador (018)**: la velocidad de escritura sale solo de la calibración histórica; `plan:measureSpeed` aporta la lectura. Con 1 a 4 muestras, p90 = p50 × 1,5, marcado «pocas muestras».
- **Aprobación desatendida (016)**: queda atada también a la identidad de origen y destino y a la huella del destino. El orden es validar, preflight, bloqueo del destino, consumo y primera escritura; un 60 (incluido `TARGET_LOCKED`) o un 70 no la consume. `finished` es solo para una `once`; una `once` cancelada queda `cancelled`. `preflight → SCHEDULE_INVALIDATED` vale solo para Runs programados.
- **`batch.validation_status`** admite `NULL` («no aplica»).
- **Réplica PostgreSQL (NC-004.7)**: reiniciar una tabla en `global_snapshot` sigue las reglas de descarte de NC-007.20 y 007.23.
- ***Snapshot* de SQL Server (005 US3 AC3)**: se conserva en `paused`, `commit_uncertain`, `recovery_required` y `manual_intervention_required` y se reutiliza al reanudar; no se borra tras una caída; se borra al llegar a `completed`, `completed_with_warnings`, `failed`, `cancelled` o `rolled_back`. Si falta al reanudar, la persona decide. Alternativa descartada: borrarlo al reabrir, porque la reanudación perdía la consistencia sin que nadie lo supiera.
- **Canales nuevos**: `results:regenerateReport` (NC-002.9) y `vault:reset` (NC-003.5).
- **NC-016.19** (ajustada): `run start` tiene dos formas excluyentes, con `--plan` o con `--schedule`.
- **Constitución 1.12.2** (parche, sin cambio de principios): `check:docs` forma parte de `make verify` (Art. IX) y las NC-011.x figuran resueltas (Art. XII). Los `plan.md` actualizan la versión verificada.
- El resto (dueños de tareas, etapas, menores) queda en cada `tasks.md` y en `documentation/ROADMAP.md`.

### 7. Ajustes de la auditoría independiente del diff

El texto normativo está en 007, 008, 002 y 011.

- En un motor `none`, un lote parcial o incierto borra y recarga el **chunk entero**, con `generation` + 1. Alternativa descartada: recargar solo el rango del lote, que mezclaba generaciones dentro del chunk.
- `rerunFailedTables` rehace y verifica el backup si la estrategia lo exige. Con un `staging_swap` ya intercambiado conserva el `_dbm_old_*` original.
- Un rollback de `staging_swap` cortado se resuelve según qué nombres existen y qué intención quedó registrada.
- Antes de quitar una FK, vista o permiso ajeno en el swap, se registra su sentencia de recreación. Lo que no se pueda recrear deja la tabla en `manual_intervention_required`.
- `delta_apply` sigue las reglas de `upsert` sobre una tabla preexistente (validación, repetición y ruta normal).
- Al arrancar tras una caída, `preflight` y `ready_to_run` pasan a `failed` y `rollback_pending` vuelve a su estado previo.
- «Sin clave en el destino» incluye el caso de ninguna clave única completa entre las columnas emparejadas.
- `drop_and_create` compara `rowsBefore` justo antes del `DROP`.
- La limpieza del ledger no borra filas de Runs sin cerrar o con lotes inciertos.

## Consecuencias

- La recuperación y el *rollback* son más conservadores. Más casos terminan en `manual_intervention_required` o «no reversible». Se acepta: la integridad va primero (Art. I).
- El esquema del TraceStore suma columnas (`generation`, `auto_remigrated`, `target_rows_final`, `target_rows_before`, `data_route`, `range_start`, `range_end`, `validation_status`) y estados por tabla (002 T002).
- Aparecen transiciones nuevas en la máquina del Run (NC-007.1). Los modelos `tla-ts` y sus tests tienen que incluirlas.
- Un destino sin ledger, o con `append` o `upsert` sobre una tabla preexistente, no usa bombeo directo: usa la ruta normal.
- Los archivos congelados no se tocaron. Los cambios entran como NC y filas de `supersede.md`.
- Quedan sincronizadas a mano varias NC y tareas en features distintas.

## Condición de revisión

Se revisa si (a) Gerardo no ratifica una NC o pide otra opción, (b) un Analyze posterior encuentra contradicciones en estas reglas, (c) las pruebas de recuperación, *rollback* o validación muestran que una regla no se puede cumplir, o (d) hace falta revertir un `append` sobre una tabla preexistente.
