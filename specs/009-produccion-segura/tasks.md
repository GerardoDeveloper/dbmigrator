---
description: "Lista de tareas de la feature 009 — Migraciones sobre bases productivas"
---

# Tareas: Migraciones sobre bases productivas

**Prerrequisitos**: 003, 006, 007, 008. **Origen**: §22 y reglas cruzadas de §11.6. Pruebas primero (deben fallar).
**Rutas**: según §5; lo que no figura en §5 está marcado «(propuesto)».

## Fase 1: Preparación
- [ ] T001 [P] Aplicar NC-009.1 y NC-009.2 (resueltas; 009.3–009.5 son duplicadas de NC-006.3, NC-004.7 y NC-003.1)
- [ ] T002 [P] Perfil de opciones «Seguro para producción» (valores por defecto conservadores de §22.3) en `src/domain/plan/`

## Fase 2: Historia 1 — Perfil conservador (P1) 🎯 MVP
- [ ] T003 [P] [US1] Test: con `production` se aplican los perfiles conservadores y se exige checklist y confirmación tipada
- [ ] T004 [P] [US1] Test: una estrategia destructiva sobre destino `production` sin backup ni `staging_swap` es rechazada
- [ ] T005 [US1] Reglas de preflight de producción en `src/application/preflight/` (una por archivo)
- [ ] T006 [US1] Sesión de solo lectura, `lock_timeout` 2 s, prioridad baja, chunks con `EXPLAIN` en cada `src/plugins/<motor>/` (coordinar con 004)

## Fase 3: Historia 2 — Ventanas de mantenimiento (P1)
- [ ] T007 [P] [US2] Test de caos: fin de ventana a mitad de chunk → pausa con checkpoint y reanudación sin pérdida ni duplicados
- [ ] T008 [P] [US2] Tests de `end < start`, zona IANA inválida y cambios de horario
- [ ] T009 [US2] `MaintenanceWindowPolicy` (propuesto) y reanudación automática al abrir la siguiente ventana

## Fase 4: Historia 3 — Parada de emergencia (P1)
- [ ] T010 [P] [US3] Test de caos: parada < 10 s, también con un lote en `commit_uncertain` (NC-009.1)
- [ ] T011 [US3] Botón siempre visible con un solo clic de confirmación; atajo en ventana y `globalShortcut` donde el SO lo permita (§22.6)
- [ ] T012 [US3] Cablear `emergencyStop` (`MigrationEngine`, §9.1) y el comando `EmergencyStop` del protocolo (§12.2); auditar en `security_event`

## Fase 5: Historia 4 — Modos de consistencia (P2)
- [ ] T013 [P] [US4] Tests de las reglas cruzadas de §11.6 sobre `consistency.mode`
- [ ] T014 [US4] Implementar `global_snapshot`, `flashback_scn`, `per_chunk`, `database_snapshot` y `frozen_source` en los plugins que los declaren (coordinar con 004/005)
- [ ] T015 [US4] Explicación en lenguaje simple del modo elegido en Revisión

## Fase 6: Historia 5 — Checklist y simulación (P2)
- [ ] T016 [P] [US5] E2E: la checklist de producción se registra en `run_confirmation`
- [ ] T017 [US5] Implementar checklist y dry-run con `EXPLAIN` (§9.2) y estimación de impacto
- [ ] T018 Sección «Impacto en el entorno productivo» del reporte (§24.2 punto 11, coordinar con 002)

## Pulido
- [ ] T019 Validar `quickstart.md`; registrar la salida de `make verify` en `docs/PROGRESS.md`

## Brechas N2 (ANALISIS-DE-BRECHAS)

- [ ] T020 [P] Plantilla del runbook de corte y su exportación (FR-012), con test *golden* del Markdown generado.

## Dependencias
US1 → US2 → US3 → US4 → US5. El Load Governor (§22.2) lo entrega la feature 007; aquí solo se configuran sus umbrales por entorno.
