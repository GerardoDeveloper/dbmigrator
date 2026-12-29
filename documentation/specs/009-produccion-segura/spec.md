# Especificación de Feature: Migraciones sobre bases productivas

**Rama de feature**: `009-produccion-segura`
**Creada**: 2026-12-12 (revisada 2026-12-12: modos de consistencia y controles alineados con §22 y §11.6)
**Estado**: Borrador
**Entrada**: *DBMigrator — Especificación de Ejecución v5.1.0* (§22, reglas cruzadas de §11.6, §27.7)

> **Fuente normativa**: `implementation-details/migraciones-sobre-bases-productivas.md` (§22, texto sin modificar). Supuesto de diseño del original: la herramienta **se va a ejecutar contra bases productivas**, generalmente en horarios de baja carga.
>
> El *Load Governor* (§22.2) se implementa en la feature 007 (`application/policies/LoadGovernor.ts`); esta feature define las políticas y controles de producción que lo configuran y la experiencia operativa.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 — Perfil conservador cuando el origen o el destino es producción (Prioridad: P1)

Como DBA quiero que, al marcar un perfil como `production`, se apliquen valores conservadores y controles reforzados, para no afectar a los usuarios del sistema productivo.

**Prueba independiente**: con un perfil `production`, el plan nace con el perfil «Seguro para producción», sesiones de solo lectura, `lock_timeout` corto y checklist obligatoria.

**Escenarios de aceptación**:
1. **Dado** `environment = production` en origen o destino, **cuando** se arma el plan, **entonces** se aplican los perfiles de seguridad conservadores de §22.3 y la Revisión exige la checklist de producción y una confirmación tipada.
2. **Dado** una estrategia destructiva sobre un destino `production`, **cuando** se revisa, **entonces** exige un backup verificado o la estrategia `staging_swap`.
3. **Dado** el origen productivo, **cuando** se abre una sesión, **entonces** es siempre de solo lectura, con `lock_timeout` corto (2 s), prioridad baja donde exista, solo parámetros de sesión y chunks indexados verificados con `EXPLAIN`.

---

### Historia de usuario 2 — Ventanas de mantenimiento (Prioridad: P1)

Como DBA quiero programar ventanas permitidas por día y hora con zona horaria IANA, para que la migración solo corra en horarios acordados.

**Escenarios de aceptación**:
1. **Dado** una ventana configurada, **cuando** se cierra, **entonces** el Run se pausa con checkpoint y se reanuda automáticamente al abrirse la siguiente (si se pausó durante la validación, vuelve por `paused → running` y enseguida a `validating`, 007 NC-007.1; la app debe estar abierta o minimizada; si estaba cerrada, reanuda al abrirla dentro de una ventana). Al arrancar, un `paused` con checkpoint válido y todos los lotes en estado final sigue en `paused`; con algún lote sin estado final pasa a `commit_uncertain` y con checkpoint inválido a `recovery_required` (007 NC-007.22) (ajustado 2026-12-28, Analyze, AN-10). La reanudación automática **solo** aplica a un Run en `paused`; nunca a uno en `commit_uncertain`, `recovery_required` o `manual_intervention_required` (NC-009.7).
2. **Dado** una ventana con `end < start`, **cuando** se evalúa, **entonces** se interpreta como que cruza la medianoche, y los cambios de horario se resuelven con la zona IANA.
3. **Dado** `timezone` inválida o `start = end`, **cuando** se valida el plan, **entonces** se rechaza.

---

### Historia de usuario 3 — Parada de emergencia (Prioridad: P1)

Como operador quiero un botón de parada de emergencia siempre visible, para frenar la escritura de inmediato.

**Escenarios de aceptación**:
1. **Dado** un Run activo, **cuando** pulso «Parada de emergencia», **entonces** pide un solo clic de confirmación (nunca frase tipada), detiene en menos de 10 s desde ese clic (presupuesto de NC-009.6), no envía lotes nuevos, aborta lo no confirmado (rollback de lo que no tiene `COMMIT` enviado) y deja todo trazado. Si un lote con `COMMIT` ya enviado no responde en `EMERGENCY_COMMIT_WAIT_MS` (5 s por defecto), queda `commit_uncertain` (el Run termina `commit_uncertain`, que se reconcilia al reanudar o con intervención; no `cancelled`), sin reintento automático, y la UI nunca lo muestra como «revertido» (NC-009.1; §22.6, §27.7).
1b. **Dado** un destino que nunca responde al `COMMIT`, **cuando** pulso «Parada de emergencia», **entonces** la parada completa en menos de 10 s y ese lote termina `commit_uncertain` (NC-009.6).
2. **Dado** una sesión Wayland sin `globalShortcut`, **cuando** uso la app, **entonces** el atajo dentro de la ventana siempre está disponible y el global solo donde el SO lo permite.
3. **Dado** la parada, **cuando** se registra, **entonces** queda en `security_event` y en `run_confirmation`/trazas del Run.

---

### Historia de usuario 4 — Modos de consistencia de lectura (Prioridad: P2)

Como DBA quiero elegir el modo de consistencia con su impacto explicado en lenguaje simple, para equilibrar exactitud y carga.

Los modos son los de §22.4 / §11.6: `global_snapshot`, `flashback_scn` (Oracle), `per_chunk` (por defecto), `database_snapshot` (SQL Server Enterprise/Developer) y `frozen_source`.

**Escenarios de aceptación**:
1. **Dado** un modo no declarado en las *capabilities* del origen, **cuando** valido las opciones, **entonces** se rechaza (`flashback_scn` y `database_snapshot` solo si el origen los declara).
2. **Dado** `global_snapshot` con origen `production` que no es réplica, **cuando** reviso, **entonces** se advierte el costo de una transacción larga.
3. **Dado** `frozen_source` con origen o destino `production`, **cuando** reviso, **entonces** debo confirmar que el origen está congelado.
4. **Dado** `per_chunk`, **cuando** termina el Run, **entonces** el reporte de deriva (L7) informa los cambios ocurridos.
5. **Dado** `database_snapshot`, **cuando** el Run está en `paused`, `commit_uncertain`, `recovery_required` o `manual_intervention_required`, **entonces** el *snapshot* se conserva y la reanudación lo reutiliza. Se borra cuando el Run llega a `completed`, `completed_with_warnings`, `failed`, `cancelled` o `rolled_back`, así que reanudar desde `failed` o `cancelled` (o correr `rerunFailedTables`) cae en «ya no existe»; si no hay credencial en ese momento, queda como limpieza pendiente visible y se hace al volver a desbloquear. Tras una caída **no** se borra. Si al reanudar ya no existe, el Run no sigue solo: la persona acepta de forma explícita continuar con consistencia por tabla (queda en la traza y en el reporte) o cancela (005 T009) (ajustado 2026-12-29, segundo Analyze, ER-46).

---

### Historia de usuario 5 — Checklist de producción y simulación (Prioridad: P2)

Como responsable del cambio quiero una checklist de producción registrada y una simulación previa, para tener evidencia de que se tomaron los recaudos.

**Escenarios de aceptación**:
1. **Dado** un Run con origen o destino `production`, **cuando** confirmo, **entonces** cada ítem de la checklist (backup verificado o staging-swap, ventana acordada, equipos notificados, réplica como origen o motivo, espacio en disco verificado automáticamente, plan de rollback revisado) queda registrado en `run_confirmation`.
2. **Dado** `isDryRun`, **cuando** se ejecuta, **entonces** corre preflight, baseline L0, DDL validado y `EXPLAIN` de las consultas sin escribir (§9.2).

### Casos límite

- Fin de ventana a mitad de un chunk largo → pausa al próximo límite de lote.
- Parada de emergencia con un lote en `commit_uncertain` (NC-009.1).
- Lectura desde réplica con lag por encima de `maxReplicaLagSeconds`.
- `governor.isEnabled = false` en producción → exige confirmación en la «Zona de riesgo» (§11.6).

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: Cada perfil DEBE tener `environment: 'development' | 'testing' | 'staging' | 'production'`, con color (producción = rojo) visible en todas las pantallas. [§22.1]
- **FR-002**: Con origen o destino `production`, el sistema DEBE aplicar los perfiles de seguridad conservadores, exigir la checklist de producción y la confirmación tipada. [§22.1, §22.3, §22.6]
- **FR-003**: Las estrategias destructivas sobre un destino `production` DEBEN exigir backup verificado o `staging_swap`. «Destructiva» tiene la definición de NC-007.13 (`truncate_and_load`, `drop_create`, `upsert`, `staging_swap` y `delta_apply`; `append` no lo es; reauditoría 2026-12-19, hallazgo 2). `delta_apply` exige en producción el backup de NC-017.14, no `staging_swap` (ajustado 2026-12-28, Analyze, AN-18). `drop_and_create` exige además que el DDL completo de la tabla original y de sus FK entrantes se pueda exportar (007 NC-007.6); si no, se bloquea (ajustado 2026-12-29, revisión independiente, RI-7). [§22.1, §9.2 paso 3]
- **FR-004**: El origen productivo DEBE leerse en sesión de solo lectura, sin DDL ni locks explícitos, con `lock_timeout` corto, prioridad baja donde exista, solo parámetros de sesión, chunks indexados verificados con `EXPLAIN`, y cierre ordenado de conexiones con verificación de que no quedan sesiones abiertas. [§22.3]
- **FR-005**: El sistema DEBE recomendar y destacar la lectura desde réplica cuando esté disponible, con control de lag. [§22.3]
- **FR-006**: Los modos de consistencia DEBEN ser los de §22.4 y validarse con las reglas cruzadas de §11.6. [§22.4, §11.6]
- **FR-007**: El destino productivo DEBE informar triggers, crecimiento esperado de logs/WAL y sugerir backups de log; `staging_swap` carga en `_dbm_stage_<tabla>_<sufijo>` y conserva la anterior como `_dbm_old_<tabla>_<sufijo>` (007 NC-007.26). [§22.5] (ajustado 2026-12-29, segundo Analyze, ER-15)
- **FR-008**: Las ventanas de mantenimiento DEBEN seguir §22.6 y el esquema `maintenanceWindows` de §11.6. [§22.6, §11.6]
- **FR-009**: La parada de emergencia DEBE cumplir §22.6 y §27.7 (un clic, sin frase tipada) y el presupuesto de tiempo de NC-009.6 (10 s en total; espera de `COMMIT` ≤ `EMERGENCY_COMMIT_WAIT_MS`). [§22.6, §27.7]
- **FR-010**: La checklist de producción y el dry-run con `EXPLAIN` DEBEN seguir §22.6 y §9.2. [§22.6, §9.2]
- **FR-011**: El reporte DEBE incluir la sección «Impacto en el entorno productivo» (carga máxima, lag máximo de réplica, decisiones del Load Governor, tiempo en pausa por ventanas). [§24.2 punto 11]
- **FR-012** *(añadido: ANALISIS-DE-BRECHAS 2.2)*: DEBE poder exportarse un **runbook de corte** (Markdown, HTML y PDF por el generador de 002) rellenado con los datos del Run: (1) antes: ventana acordada, congelamiento de escrituras en el origen, backup verificado o `staging_swap`, responsables; (2) durante: pasos del Run, criterios de validación (niveles L de 008) y punto de no retorno; (3) cambio de aplicaciones: lista de cadenas de conexión a actualizar (completada por el usuario); (4) después: verificación y monitoreo; (5) vuelta atrás: procedimiento según la estrategia elegida y límite de tiempo para decidirla. Cada paso tiene casilla y campo de responsable.

- **FR-013** *(añadido: pedido de Gerardo, 2026-12-20; 015 FR-043, ADR-0026)*: La parada de emergencia DEBE tener un **modelo `tla-ts`** en `src/backend/tla-tsTest/` (`emergency-stop.tla.ts`) que recorra el intercalado entre la parada, los lotes en vuelo, los `COMMIT` con y sin respuesta, y el vencimiento de `EMERGENCY_COMMIT_WAIT_MS`, y que verifique: (a) **tras la parada no empieza ningún lote nuevo** (NC-009.1 punto 1); (b) **siempre se llega a un estado terminal** (`cancelled`, `commit_uncertain` o el estado terminal que el Run ya hubiera alcanzado; vivacidad, NC-009.6); (c) un **`COMMIT` sin respuesta termina `commit_uncertain`** y nunca `cancelled` (NC-009.1, NC-009.7 punto 1); (d) en un motor `transactionalWrites: none`, un lote cuya escritura no terminó queda `partial` y el Run `commit_uncertain` (NC-009.7 punto 2). Se usa porque la parada intercala procesos y relojes, y ningún caso de caos recorre todos los órdenes posibles. Los resultados los evalúan los agentes según 015 FR-043.

- **Notas de cruce** *(ampliado: features 016 y 017, 2026-12-19; no reescriben los requisitos de arriba)*: (a) la feature 016 exige una **aprobación de ejecución desatendida** firmada para correr o programar un destino `production` sin una persona delante, creada después de pasar la checklist de FR-010 y la confirmación tipada (NC-003.1); (b) el corte de la feature 017 usa la checklist de FR-010 (congelamiento de escrituras en el origen) y el runbook de FR-012. Ver `documentation/specs/016-cli-programacion-y-plantillas/spec.md` y `documentation/specs/017-migracion-incremental/spec.md`.

### Entidades clave

- **Environment**, **MaintenanceWindow** (`daysOfWeek`, `start`, `end`, `timezone`), **ConsistencyMode**, **EmergencyStop**, **ProductionChecklistItem** (en `run_confirmation`)

## Criterios de éxito *(obligatorio)*

- **SC-001**: La parada de emergencia detiene la escritura en menos de 10 s en el test de caos (§22.6).
- **SC-002**: Cerrar una ventana pausa el Run con checkpoint y reanudar no produce pérdida ni duplicados.
- **SC-003**: Con origen `production`, ninguna sesión de origen escribe ni toma locks explícitos (test); el único caso permitido es el *database snapshot* de SQL Server (§10.5, §29.5).
- **SC-004**: La checklist de producción queda íntegra en `run_confirmation`.

## Supuestos

- La responsabilidad de congelar el origen en `frozen_source` es del operador; la app solo exige confirmarlo.
- La lectura desde réplica es una recomendación, no el valor por defecto.

## Aclaraciones (todas resueltas)

- [RESUELTO 2026-12-12: NC-009.1 — *(Se deriva de §9.10 y NC-007.2.)* La parada de emergencia garantiza en < 10 s: (1) no se envía ningún lote nuevo; (2) los lotes sin `COMMIT` enviado se abortan (rollback de su transacción); (3) para los lotes con `COMMIT` ya enviado se espera la respuesta hasta agotar el plazo *[el plazo se define en NC-009.6]* y, si no llega, el lote queda `commit_uncertain`. Por lo tanto «revierte el lote en curso» de §22.6 se lee «aborta lo no confirmado». Estado final: `cancelled` si no quedó ningún lote incierto; `commit_uncertain` si quedó alguno (se reconcilia al reanudar o con intervención). La UI dice cuántos lotes quedaron inciertos y nunca muestra «revertido» para ellos.]
- [RESUELTO 2026-12-12: NC-009.2 — **Confirmación del operador + verificación técnica de mejor esfuerzo.** Al empezar y al terminar el Run se toman, por tabla, los conteos L0 y un marcador de cambios del motor: `MAX(rowversion)` si la tabla tiene esa columna y `sys.dm_db_index_usage_stats.last_user_update` (SQL Server); contadores `n_tup_ins/upd/del` de `pg_stat_user_tables` (PostgreSQL); `MAX(ORA_ROWSCN)` o `DBA_TAB_MODIFICATIONS` (Oracle); `CHECKSUM TABLE` opcional (MySQL/MariaDB). Si algún marcador cambió, el Run termina `completed_with_warnings`, las tablas afectadas se marcan en el reporte («el origen cambió durante la migración») y la validación L1/L2 de esas tablas pierde su garantía. Donde el motor no ofrece marcador, el reporte dice que la congelación solo está confirmada por el operador.]
- [RESUELTO 2026-12-12 (duplicada; se decide en NC-006.3): NC-009.3 — misma pregunta que NC-006.3.]
- [RESUELTO 2026-12-12 (duplicada; se decide en NC-004.7): NC-009.4 — misma pregunta que NC-004.7.]
- [RESUELTO 2026-12-12 (duplicada; se decide en NC-003.1): NC-009.5 — misma pregunta que NC-003.1.]
- [RESUELTO 2026-12-19: NC-009.6 — *(Gerardo, opción recomendada; define el «plazo» que NC-009.1 dejaba abierto.)* **Presupuesto total de la parada de emergencia: 10 s desde el clic de confirmación.** (1) De inmediato: se deja de enviar lotes y se abortan **en paralelo** los lotes sin `COMMIT` enviado. (2) Los lotes con `COMMIT` enviado esperan como máximo `EMERGENCY_COMMIT_WAIT_MS = 5000` (constante; configurable entre 1000 y 8000 en opciones avanzadas; nunca por encima de 8000). (3) Al vencer ese plazo, los lotes sin respuesta pasan a `commit_uncertain` y el driver envía cancelación o cierra la conexión. (4) El tiempo restante (hasta los 10 s) es para abortos, cierre de conexiones y vaciado de la traza. Estado final y mensajes de la UI: los de NC-009.1. **Prueba de aceptación**: con un destino que nunca responde al `COMMIT`, la parada completa en < 10 s y el lote termina `commit_uncertain` (tarea T021).]
- [RESUELTO 2026-12-19 (opción recomendada, reauditoría, hallazgos 2, 3, 4 y 5): NC-009.7 — **Parada de emergencia y reanudaciones sobre estados inciertos.** (1) **`CommitState`** (NC-011.7): la parada sabe, por lote, si hay un `COMMIT` en vuelo (`sent_unacked`). Si al vencer `EMERGENCY_COMMIT_WAIT_MS` queda alguno, el Run pasa `cancelling → commit_uncertain` (transición nueva de NC-007.14). (2) **Motores con `transactionalWrites: none`** (NC-004.11): no hay `COMMIT` que esperar, así que la parada espera a que **termine la escritura del lote en curso** hasta `EMERGENCY_COMMIT_WAIT_MS`; si no termina, el lote queda `partial` (NC-002.12) y el Run `commit_uncertain`. (3) **Ninguna reanudación automática** —la de la ventana de mantenimiento (T009), `autoResume`, la programación de 016 y las cadenas de 017— aplica a un Run en `commit_uncertain`, `recovery_required` o `manual_intervention_required` (NC-007.14): esos estados se reanudan solo por una persona (UI con confirmación tipada; CLI con TTY interactiva, escribir el id del Run y la contraseña maestra tipeada en la TTY, NC-016.14). (4) **Reanudar desde `paused` en producción** reutiliza la aprobación solo si el hash del plan y la huella del destino coinciden y la aprobación no venció. Un `paused` solo llega a reanudarse si cumple 007 NC-007.22 (ajustado 2026-12-28, Analyze, AN-10). (5) «Destructiva» se define en NC-007.13; FR-003 se lee con esa definición.]
- [RESUELTO 2026-12-20 (opción más segura y simple elegida por el agente; ratificada por Gerardo el 2026-12-26): NC-009.8 — **El tiempo en el modelo `tla-ts` de la parada** (FR-013). TLA+ no tiene reloj real: el plazo de `EMERGENCY_COMMIT_WAIT_MS` se modela como un **evento de vencimiento** que puede ocurrir en cualquier momento mientras haya un `COMMIT` sin respuesta, no como milisegundos. Para que la vivacidad (b) tenga sentido, ese evento lleva `@fair` **porque el reloj real lo garantiza** (el temporizador de NC-009.6 siempre vence). El **presupuesto de 10 s** no se verifica en el modelo: lo prueba T021 con reloj falso y Toxiproxy. Si el modelo y NC-009.1 o NC-009.6 divergen, mandan estos y se corrige el modelo.]
