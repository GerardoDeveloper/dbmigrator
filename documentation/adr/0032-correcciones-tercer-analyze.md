# ADR-0032: Correcciones del tercer Analyze de Spec-kit

> Para quién: quien necesite saber qué cambió después del tercer Analyze (2026-12-29) en retención, claves, vaciado de tablas, filas rechazadas, programación e incremental, y por qué. Supone haber leído `.specify/memory/constitution.md` (Arts. I, IV, VI y VII), `.specify/memory/supersede.md`, ADR-0031 y ADR-0019.

**Estado**: Aceptado (Gerardo, 2026-12-31) · **Decisor**: Gerardo aprobó corregir los 36 hallazgos (2026-12-29) y ratificó las 8 NC nuevas y los ajustes (2026-12-31).

## Contexto

El tercer Analyze dio 36 hallazgos (TA-01 a TA-36). Los más graves son de integridad: un `CASCADE` que borra hijas sin avisar, una purga o una rotación que se lleva trabajo abierto, claves que se pierden con Runs sin cerrar y un delta que no puede cerrar porque falta un padre.

Este ADR junta las decisiones. El texto normativo vive en cada `spec.md` y en `supersede.md`.

## Opciones

1. **Corregir sin ADR.** Descartada: las reglas cruzan 002, 003, 007, 016, 017 y 018, y se perdería el porqué.
2. **Un ADR por tema.** Descartada: se repetiría el contexto.
3. **Un ADR resumen que apunta a cada NC.** Elegida, como ADR-0031.

## Decisión

**Run abierto** (NC-002.13): no terminal y ya empezado (de `preflight` en adelante), en `manual_intervention_required` o `rollback_failed`, o con un lote `uncertain` o `partial` sin resolver; o parte de una cadena de 017 no terminal, o `failed` o `cancelled` con el backup sin descartar.

| NC | Decisión | Porqué |
|---|---|---|
| 002.13 | La retención cuenta desde el fin del Run y no toca uno abierto; uno cerrado pierde su `batch` entero (`batch_purged_at`) y no se reanuda ni se revalida. `results:discardResume` vale para cualquier `failed` o `cancelled` y cierra al que tiene lotes inciertos. La rotación se rechaza con trabajo abierto, comparaciones `paused` o pendientes (un ledger vacío no frena), copia al archivo nuevo lo que usan las programaciones `active` y, cortada, se termina o se deshace al arrancar. El ledger de un Run completado o revertido que no se pudo borrar se reintenta desde `dropOldTables` | Purgar o rotar a mitad deja un Run que no se puede recuperar ni revertir; la rotación tiene que tener salida |
| 003.7 | Restablecer el vault borra las claves de firma; se rechaza con un Run o comparación en ejecución; todo Run que tenía clave queda con `key_lost_at` (las claves se generan al entrar a `preflight`) y las cadenas no terminales, `blocked_drift` en el mismo paso. Un `commit_uncertain` con la clave perdida va a `manual_intervention_required → failed`, salvo el del delta de una cadena `cancelled` sin inciertos (`cancelled`). Las firmas llevan `key_id`: «no verificable» solo si un restablecimiento registrado lo incluye (basta la intención o el evento en cola); si no, «clave desconocida», que es falla. La intención se registra antes y un corte se completa al arrancar | Quien olvidó la contraseña tiene que poder restablecer, sabiendo qué pierde |
| 003.8 | El bloqueo por inactividad borra las credenciales que no usa un Run o una comparación en ejecución (un Run `paused` las pierde), no las claves de firma vivas. Los eventos previos al primer desbloqueo esperan en `pending_security_event` y se firman con `signed_late`; `pending_event_id` evita duplicarlos. Cada Run tiene además una clave de datos para las PK (008 NC-008.6) | Un Run largo tiene que terminar y firmar su reporte; `security_event` no admite filas sin firma |
| 007.28 | Vaciar o borrar nunca lleva `CASCADE`. FK entrantes: se quitan y recrean (`derived`) o se rechaza (`existing`; si aparece después y hay que descartar un chunk, no se borra y la tabla queda `failed`). El rollback de `upsert` restaura por clave. Todo rollback sobre una tabla viva desactiva *triggers* | Un `CASCADE` borra datos ajenos sin avisar |
| 007.29 | Con filas rechazadas, L1 exige leídas = confirmadas + rechazadas (del intento confirmado, `batch_id` y `attempt`, persistidas antes del `COMMIT`; ante un error de fila el lote se revierte y `engine` envía un intento nuevo, sin cambiar el protocolo), el digest va sobre las confirmadas y las relecturas excluyen las PK rechazadas; el máximo es `verified_with_warnings`, sin `CopyChunk` y la base de una cadena exige `abort`. Solo en destinos `per_batch`; la `idempotency_key` no cambia entre intentos | Sin la cuenta completa no se distingue un rechazo de una pérdida |
| 016.21 | Cada ocurrencia se reclama una sola vez con una clave única, y solo con la programación `active`; `run cancel` la ocupa. Orden: vault, reclamar, comprobar la aprobación, preflight y consumirla (FR-014). Reclamada y sin efectos tras un corte, pasa a `missed`; una `once` pasa a `finished` al terminar o perderse, no al reclamar. `schedule cancel` cancela también el Run `scheduled` de la próxima, y un `scheduled` de una programación no `active` pasa a `cancelled` | App y CLI no pueden correr la misma dos veces, y un rechazo no gasta la aprobación |
| 016.22 | Una destructiva fuera de producción se confirma al programar y vale para la serie; cambiar plan o destino la invalida. El `ScheduleStore` la guarda completa y cada ocurrencia escribe su `run_confirmation` | La corrida desatendida no tiene quién confirme en el momento, y la confirmación sobrevive a la rotación |
| 017.17 | Un delta trae por clave el padre o la fila en conflicto (`MAX_DELTA_KEY_HOPS` = 16). `rerunFailedTables` puede usar un `hi` nuevo con el mismo `lo` | En un origen vivo, un `hi` fijo puede no cerrar nunca |

**Rollback y delta** (NC de 007 y 017). Porqué: un corte o un choque a mitad no puede dejar datos mezclados ni borrar de más.

- Un rollback empezado no se reanuda como carga (`resume_discarded_at`); desde `rollback_failed` solo sigue a `rolling_back` o `failed`, y la cadena sigue frenada (007.1, 007.25; 017.14 y 017.15).
- Lo que pueda frenarlo se comprueba en `rollback_pending`: si falla, el Run vuelve a su estado previo sin escribir; si falla una desactivación ya en `rolling_back`, se reactiva lo desactivado y queda `rollback_failed` sin datos escritos, reintentable. Con lotes inciertos no empieza sin comprobar que la transacción vieja ya no puede confirmar. Los valores únicos que cambiaron de fila se borran y reinsertan en una transacción si es seguro (si la cadena supera un lote, no empieza). No cuentan las hijas que el mismo rollback o delta borra (007.28). Tampoco empieza con una fila del backup sin padre; un ledger ya borrado por `dropOldTables` cuenta como transacción terminada.
- En un Run que ya no se puede reanudar, y en `rolled_back`, se descartan los lotes pendientes y `partial` y, comprobados los inciertos, «reactivar» se ofrece siempre (007.20). Un lote nuevo en un chunk cerrado lo reabre y vuelve a comparar la deriva (017.13).
- Antes de borrar una tabla se quitan las FK que el Run creó o recreó, y se va de hijas a padres (007.25, 007.28).
- Con `key_lost_at` se compara con una clave efímera; `rolled_back` limpia el ledger; en `existing`, una FK creada antes del primer `TRUNCATE` deja la tabla `failed` sin efectos.
- En un delta, una hija que cambió se relee en el origen antes de dejar la tabla `failed`; una recarga por `staging_swap` quita las FK entrantes y las recrea al final; con `chain_key_lost` y un delta aplicado se ofrece el rollback (017).

**Ajustes a NC existentes**:

- **003.3**: en pausa las credenciales se conservan solo mientras el vault sigue abierto.
- **008.11**: la relectura de un lote excluye sus PK rechazadas.

- **007.1**: `commit_uncertain → cancelled`, solo para el Run delta de una cadena `cancelled` sin lotes inciertos. Al arrancar, un `scheduled` de una programación no `active` pasa a `cancelled`, y uno reclamado y sin efectos, a `missed`.
- **017.9**: la columna de marca es `NOT NULL`; si no, se elige otra o la tabla se recarga entera en cada delta.
- **018.5** (y 018.9): si la ventana se cierra a mitad, `compare` guarda checkpoint, sale con 15 y se sigue con `compare --resume`. Con alguna columna sensible o `sensitiveData=true`, sus límites de rango van cifrados con la clave de datos de la comparación (018.13, 018.14). Una comparación huérfana pasa a `paused` o `failed`.

Fuera de las NC: el *snapshot* sobre el *mirror* lo crea el DBA y ese camino se prueba con un doble (005); la Etapa 8 puede cerrar sin el perfil `aws-rds-db2` ni la ayuda de 013 T018, que pasan a la salida de la 7 o la 6 (ROADMAP).

El resto de los TA (orden de etapas, tareas, dueños y ajustes puntuales) queda en cada `tasks.md`, en los `spec.md` y en `documentation/ROADMAP.md`.

## Alternativas descartadas

- **Purgar `batch` por la fecha de la fila**: deja un Run a medias, sin datos para reanudar.
- **Rechazar el restablecimiento con Runs abiertos**: quien olvidó la contraseña no podría cerrarlos nunca.
- **Cerrar también las claves de firma al bloquear**: el Run terminaría sin traza firmada.
- **Vaciar con `CASCADE` o con las FK puestas** cuando el motor lo permite: `ON DELETE CASCADE` borraría las hijas.
- **Rollback de `upsert` vaciando la tabla**: obligaba a tocar FK y a borrar filas que no eran del Run.
- **Traducir el filtro libre al destino en el comparador**: no se puede con un SQL libre; lo que sobra se informa.
- **Repetir siempre el mismo `hi` al reprocesar**: la tabla podía no cerrar nunca.

## Consecuencias

- Hay más casos que terminan en rechazo del preflight, en un rollback que no empieza o en `rollback_failed`. Se acepta: la integridad va primero (Art. I).
- El TraceStore suma `migration_run.batch_purged_at`, `key_lost_at`, `resume_discarded_at`, `row_reject.batch_id`, `attempt` y `generation`, `security_event.signed_late` y `pending_event_id` y `key_id` en las firmas; la App DB, `pending_security_event` y las intenciones de rotar y restablecer; el IPC, el canal `results:discardResume`. Los archivos archivados quedan de solo lectura.
- La máquina del Run suma una transición y motivos nuevos; los tests y modelos `tla-ts` la incluyen.
- La rotación puede quedar bloqueada hasta que la persona cierre sus Runs abiertos.
- Los archivos congelados no se tocaron. Los cambios entran como NC y filas de `supersede.md`.

## Condición de revisión

Se revisa si (a) Gerardo no ratifica una NC o pide otra opción, (b) un Analyze posterior encuentra contradicciones, (c) las pruebas muestran que una regla no se puede cumplir, o (d) hace falta rotar o purgar con trabajo abierto.
