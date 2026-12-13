# Tareas: Sidecar Java

**Entrada**: `spec.md`, `plan.md`, `adr-0003-sidecar-java.md` · Prerrequisito: protocolo y suite de conformidad de la 011.

## Fase 0: Decisiones y spike
- [ ] T001 Registrar NC-014.1 a NC-014.5 (resueltas) y ADR-0003 en `docs/DECISIONS.md`.
- [ ] T002 Spike: runtime `jlink` con los módulos que usan JCC, Teradata JDBC, `ojdbc8` y UCanAccess; medir tamaño por plataforma, tiempo de arranque con y sin caché AOT, y memoria en reposo.
- [ ] T003 Spike: dos versiones de `ojdbc` en cargadores de clases aislados dentro de un mismo proceso.

## Fase 1: Esqueleto (US1)
- [ ] T004 `drivers/jvm/` con Gradle, toolchain Java 25 fijado, `CLAUDE.md` para agentes y gates de CI (FR-010).
- [ ] T005 Servidor del protocolo Protobuf sobre `stdin`/`stdout` con las reglas de 012 FR-005 y FR-008 (cierre de `stdin` ⇒ terminar).
- [ ] T006 Codificación canónica y *digest* L1 en Java contra `tests/golden/`; la suite de conformidad corre contra Go y Java (FR-008).
- [ ] T007 Cargador de clases aislado por driver y gestión de *jars* del usuario con *hash* y confirmación (FR-003, FR-004).

## Fase 2: Drivers (según ADR por motor)
- [ ] T008 [P] Db2 (JCC) con licencia Db2 Connect para z/OS e IBM i.
- [ ] T009 [P] Informix (Informix JDBC).
- [ ] T010 [P] SAP ASE (jConnect aportado por el usuario).
- [ ] T011 [P] Teradata (Teradata JDBC).
- [ ] T012 [P] Oracle < 12.1 (`ojdbc8`, NC-014.3).
- [ ] T013 [P] Access lectura y escritura (UCanAccess/Jackcess).
- [ ] T014 [P] Excel (Apache POI, NC-014.4).

## Fase 3: Empaquetado
- [ ] T015 Runtime `jlink` por plataforma en el bundle de Tauri y en el manifiesto de integridad (012 FR-014); `THIRD-PARTY-NOTICES` con las licencias Java (001 FR-027, NC-014.2).
- [ ] T016 Tope de heap atado al Load Governor (FR-006) y prueba de caída de la JVM sin afectar a otros motores (SC-003).

## Dependencias
Fase 0 → Fase 1 → Fase 2 (en el orden de entrega de NC-013.7) → Fase 3.
