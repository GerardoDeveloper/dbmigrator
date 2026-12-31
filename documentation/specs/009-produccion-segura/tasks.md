---
description: "Lista de tareas de la feature 009 — Migraciones sobre bases productivas"
---

# Tareas: Migraciones sobre bases productivas

**Prerrequisitos**: 003, 006, 007, 008. **Origen**: §22 y reglas cruzadas de §11.6. Pruebas primero (deben fallar).
**Rutas**: según §5; lo que no figura en §5 está marcado «(propuesto)».
**Etapa del ROADMAP**: la 5 (integridad y producción segura), entera. El catálogo y el servicio de 010 T018 ya existen desde la Etapa 1; T011 solo suma ahí el atajo de parada (ajustado 2026-12-29, tercer Analyze, TA-26).

## Fase 1: Preparación
- [ ] T001 [P] NC-009.1 y NC-009.2 **ya incorporadas en `spec.md`; sin trabajo propio** (009.3–009.5 son duplicadas de NC-006.3, NC-004.7 y NC-003.1). Su prueba: NC-009.1 en T010 y los marcadores de cambio del origen de NC-009.2 (conteos L0 y marcador por motor al empezar y al terminar el Run) se implementan y prueban en T014
- [ ] T002 [P] Perfil de opciones «Seguro para producción» (valores por defecto conservadores de §22.3) en `src/backend/domain/plan/`

**Salida**: el perfil «Seguro para producción» existe en `src/backend/domain/plan/` con test (FR-002).

## Fase 2: Historia 1 — Perfil conservador (P1) — Etapa 5
- [ ] T003 [P] [US1] Test: con `production` se aplican los perfiles conservadores y se exige checklist y confirmación tipada
- [ ] T004 [P] [US1] Test: una estrategia destructiva sobre destino `production` sin backup ni `staging_swap` es rechazada
- [ ] T005 [US1] Reglas de preflight de producción en `src/backend/application/preflight/` (una por archivo), con un test por regla. Incluyen: recomendar la lectura desde réplica con control de lag (FR-005, usa `LoadProbe`, 004 T022), informar los triggers del destino, informar el crecimiento esperado de log/WAL y sugerir backup de log (FR-007), y bloquear `drop_and_create` si no se puede exportar el DDL de la tabla original y de sus FK entrantes (FR-003, 007 NC-007.6; RI-7)
- [ ] T006 [US1] Sesión de solo lectura, `lock_timeout` 2 s, prioridad baja, chunks con `EXPLAIN` en cada `src/backend/plugins/<motor>/` (coordinar con 004)

**Salida**: FR-002, FR-003 y FR-004 demostrados; SC-003 (ninguna sesión de origen `production` escribe ni toma locks explícitos).

## Fase 3: Historia 2 — Ventanas de mantenimiento (P1)
- [ ] T007 [P] [US2] Test de caos: fin de ventana a mitad de chunk → pausa con checkpoint y reanudación sin pérdida ni duplicados
- [ ] T008 [P] [US2] Tests de `end < start`, zona IANA inválida y cambios de horario
- [ ] T009 [US2] `MaintenanceWindowPolicy` (propuesto) y reanudación automática al abrir la siguiente ventana, **solo para Runs en `paused`** (también los pausados durante la validación: `paused → running → validating`, 007 NC-007.1): nunca para `commit_uncertain`, `recovery_required` ni `manual_intervention_required` (NC-009.7; test negativo por cada estado). Un `paused` recuperado al arrancar solo se reanuda dentro de su ventana (007 NC-007.22)

**Salida**: SC-002 demostrado y FR-008 cubierto.

## Fase 4: Historia 3 — Parada de emergencia (P1)
- [ ] T010 [P] [US3] Test de caos: parada < 10 s, también con un lote en `commit_uncertain` (NC-009.1; presupuesto de tiempo en NC-009.6, tareas T021–T022). Cubre además la parada durante `validating` y durante `resuming` (`→ cancelling` o `→ commit_uncertain`, 007 NC-007.1) y que, con una tabla en `manual_intervention_required`, la parada en la validación sigue esas mismas transiciones (sin la parada, el Run termina `validating → manual_intervention_required`). La transición `commit_uncertain → cancelled` (007 NC-007.1) es solo del Run delta de una cadena `cancelled`: acá se prueba que la parada de un Run suelto con un lote incierto queda `commit_uncertain` y no la toma; la prueba con cadena va en 017 T010 (ajustado 2026-12-29, tercer Analyze, TA-04)
- [ ] T011 [US3] Botón siempre visible con un solo clic de confirmación; atajo en ventana y atajo global donde el SO lo permita (§22.6), que registra el shell del lado Rust y no el WebView (012 FR-001, H-28). Tecla por defecto `Ctrl+Shift+F12` (H-25) y registro en el catálogo de atajos de 010 FR-012, cuyo servicio ya entregó 010 T018 en la Etapa 1 (H-29) (ajustado 2026-12-29, tercer Analyze, TA-26). Depende de 010 T018 (catálogo y servicio)
- [ ] T012 [US3] Cablear `emergencyStop` (`MigrationEngine`, §9.1) y el comando `EmergencyStop` del protocolo (§12.2); auditar en `security_event`. Pasa por `OperationAuthorizer`; **depende de 001 T059**. Antes de codificar, definir con `/speckit-clarify` cómo se audita la parada sin que el autorizador pueda negarla (NC-009.1, NC-009.6): hoy rechaza sin reglas o sin registro (ajustado 2026-12-31, ADR-0034)

**Salida**: SC-001 demostrado (parada < 10 s en el test de caos) y FR-009 cubierto, con NC-009.1 verificada (aborta lo no confirmado; sin reintento automático).

## Fase 5: Historia 4 — Modos de consistencia (P2)
- [ ] T013 [P] [US4] Tests de las reglas cruzadas de §11.6 sobre `consistency.mode`
- [ ] T014 [US4] Implementar `global_snapshot`, `flashback_scn`, `per_chunk` y `frozen_source` en los plugins que los declaren (coordinar con 004/005), más los marcadores de cambio del origen de NC-009.2. Usa el puerto `SnapshotManager`: depende de 004 T024 (a). `database_snapshot` es de **005 T009**, incluido su ciclo de vida: se conserva en `paused`, `commit_uncertain`, `recovery_required` y `manual_intervention_required` y se reutiliza al reanudar; se borra al llegar a `completed`, `completed_with_warnings`, `failed`, `cancelled` o `rolled_back` (sin credencial queda como limpieza pendiente visible y se hace al desbloquear); tras una caída no se borra; si al reanudar no existe, la persona acepta explícitamente seguir con consistencia por tabla o cancela. Esta tarea solo lo integra (AN-40) (ajustado 2026-12-29, segundo Analyze, ER-46)
- [ ] T015 [US4] Explicación en lenguaje simple del modo elegido en Revisión

**Salida**: FR-006 demostrado: un modo no declarado en las *capabilities* se rechaza; `frozen_source` marca `completed_with_warnings` si un marcador cambió (NC-009.2).

## Fase 6: Historia 5 — Checklist y simulación (P2)
- [ ] T016 [P] [US5] E2E: la checklist de producción se registra en `run_confirmation`
- [ ] T017 [US5] Implementar checklist y dry-run con `EXPLAIN` (§9.2) y estimación de impacto
- [ ] T018 Sección «Impacto en el entorno productivo» del reporte (§24.2 punto 11, coordinar con 002)

**Salida**: SC-004 demostrado (checklist íntegra en `run_confirmation`) y FR-010 y FR-011 cubiertos.

## Pulido
- [ ] T019 Validar `quickstart.md`; registrar la salida de `make verify` en `documentation/PROGRESS.md`

**Salida**: `make verify` en verde con su salida real en `documentation/PROGRESS.md`; las pruebas de `test-hardened` cubren cortes, caídas de red y `commit_uncertain` (criterio de la Etapa 5).

## Brechas N2 (ANALISIS-DE-BRECHAS)

- [ ] T020 [P] Plantilla del runbook de corte y su exportación (FR-012), con test *golden* del Markdown generado.

**Salida**: FR-012 demostrado con el test *golden* del runbook.

## Brechas de la parada de emergencia (NC-009.6)

- [ ] T021 [P] [US3] Test de caos con un destino que **nunca responde al `COMMIT`** (Toxiproxy): la parada completa en < 10 s desde el clic y el lote termina `commit_uncertain`; con reloj falso, la espera de `COMMIT` no supera `EMERGENCY_COMMIT_WAIT_MS` y el cancelar/cerrar conexión ocurre al vencer. Además, abortos en paralelo de lotes sin `COMMIT` enviado.
- [ ] T022 [US3] Implementar el presupuesto de NC-009.6: constante `EMERGENCY_COMMIT_WAIT_MS = 5000` en `src/backend/domain/` (propuesto), opción avanzada validada con Zod en 1000–8000 (rechaza lo que supere 8000), cancelación o cierre de conexión por driver al vencer el plazo y reserva del resto del tiempo para abortos, cierre y vaciado de la traza.

**Salida**: SC-001 con NC-009.6 demostrada: parada < 10 s también con un `COMMIT` que no responde.

## Reauditoría 2026-12-19 (NC-009.7)

- [ ] T023 [P] [US3] Tests primero: (a) la parada con un lote en `sent_unacked` (`CommitState`, NC-011.7) termina `commit_uncertain` por la transición `cancelling → commit_uncertain`; (b) en un motor `transactionalWrites: none` la parada espera la escritura del lote hasta `EMERGENCY_COMMIT_WAIT_MS` y, si no termina, deja el lote `partial` y el Run `commit_uncertain`; (c) la reanudación de `paused` en producción con el hash del plan o la huella del destino cambiados, o con la aprobación vencida, se rechaza.
- [ ] T024 [US3] Implementar NC-009.7 en `application/use-cases/execution/` y `application/policies/`: lectura de `CommitState`, espera por tipo de motor según `transactionalWrites` y chequeo de aprobación al reanudar. Depende de 007 T034 y de 011 T033 y T034.

**Salida**: NC-009.7 demostrada por T023.

## Verificación formal de la parada de emergencia (FR-013, NC-009.8; pedido de Gerardo, 2026-12-20)

- [ ] T025 [US3] Modelo `src/backend/tla-tsTest/emergency-stop.tla.ts` (015 FR-043): la parada, los lotes en vuelo, los `COMMIT` con y sin respuesta, el vencimiento de `EMERGENCY_COMMIT_WAIT_MS` como evento con `@fair` justificado (NC-009.8) y los motores con `transactionalWrites: none`; incluye las transiciones de 007 NC-007.1 desde `validating` y `resuming` (parada durante la validación o la reanudación; desde `validating` también existe `→ manual_intervention_required`, un terminal que el Run puede alcanzar antes de la parada); el grafo del modelo incluye `commit_uncertain → cancelled` solo con la guarda «Run delta de una cadena `cancelled` y sin lotes inciertos» (007 NC-007.1), que la parada de un Run suelto nunca cumple (ajustado 2026-12-29, tercer Analyze, TA-04); invariantes y vivacidad de FR-013, cada una con TSDoc que cita su FR/NC. Corre con `make test-tla`; los agentes evalúan el resultado según 015 FR-043 (un contraejemplo corrige el diseño o el código y después el modelo, nunca la propiedad). **Depende de 015 T034, de T022 y T024** (el diseño que modela) **y de 007 T040** (reutiliza el vocabulario del lote y del estado `commit_uncertain`). Se escribe después de T022 y T024 para que el modelo refleje el diseño implementado; si el modelo halla un defecto, se corrige el código de esas tareas y se repite T021 y T023. **Salida**: `make test-tla` en verde con el modelo y su extracto real en `documentation/PROGRESS.md`.

## Dependencias
US1 → US2 → US3 → US4 → US5. El Load Governor (§22.2) lo entrega la feature 007; aquí solo se configuran sus umbrales por entorno.
