# Tareas: Sidecar Java

**Entrada**: `spec.md`, `plan.md`, `adr-0003-sidecar-java.md` · Prerrequisito: protocolo y suite de conformidad de la 011 (Etapa 3). El sidecar Java es de la **Etapa 8** del ROADMAP; sus spikes son de la Etapa 0 y los motores no empresariales se entregan en las Etapas 9 y 10.

## Fase 0: Decisiones y spike — Etapa 0
- [ ] T001 Registrar NC-014.1 a NC-014.5 (resueltas) y ADR-0003 en `documentation/DECISIONS.md`.
- [ ] T002 *(parcial: medido en Linux x64, ADR-0014 «Propuesto»; faltan Linux ARM64, Windows x64 y Windows ARM64, de una persona — ver PROGRESS 2026-12-13)* Spike: runtime `jlink` con los módulos que usan JCC, Teradata JDBC, `ojdbc8` y UCanAccess; medir tamaño por plataforma, tiempo de arranque con y sin caché AOT, y memoria en reposo.
- [x] T003 Spike: dos versiones de `ojdbc` en cargadores de clases aislados dentro de un mismo proceso.

**Salida**: un ADR por spike en `documentation/DECISIONS.md` con los números medidos (tamaño, arranque, memoria) que definen NC-014.1; FR-003 con evidencia de aislamiento de dos `ojdbc`.

## Fase 1: Esqueleto (US1) — Etapa 8
- [ ] T004 `src/backend/drivers/jvm/` con Gradle, toolchain Java 25 fijado, `CLAUDE.md` para agentes y gates de CI (FR-010). Activa el control de `lib` de Java (015 T033c, ArchUnit) y arma la imagen `jlink` modular que corre en el module path (plan, hallazgo 49); ningún código en `lib/` antes de ese control.
- [ ] T005 Servidor del protocolo Protobuf sobre `stdin`/`stdout` con las reglas de 012 FR-005 y FR-008 (cierre de `stdin` ⇒ terminar).
- [ ] T006 Codificación canónica y *digest* L1 en Java contra `tests/golden/`; la suite de conformidad corre contra Go y Java (FR-008). **Necesita** el codificador canónico de 008 (T002, T004 y T006 de la 008), adelantado a la Etapa 3.
- [ ] T007 Cargador de clases aislado por driver y gestión de *jars* del usuario con *hash* y confirmación (FR-003, FR-004). Un *jar* nuevo o cambiado se aplica reiniciando el sidecar, nunca en caliente ni con un Run activo que lo use (se bloquea hasta que termine; ADR-0015); prueba: cambiar el *jar* con un Run activo queda bloqueado y, al terminar, el sidecar reinicia con el *jar* nuevo.

**Salida**: FR-001, FR-003, FR-004, FR-007 y FR-008 demostrados; SC-002 (la suite de conformidad pasa idéntica contra Go y Java con los mismos vectores dorados).

## Fase 2: Drivers (según ADR por motor)
- [ ] T008 [P] **Etapa 8**. Db2 (JCC) con licencia Db2 Connect para z/OS e IBM i.
- [ ] T009 [P] **Etapa 8**. Informix (Informix JDBC).
- [ ] T010 [P] **Etapa 8**. SAP ASE (jConnect aportado por el usuario).
- [ ] T011 [P] **Etapa 9**. Teradata (Teradata JDBC descargado a pedido).
- [ ] T012 [P] **Etapa 8**. Oracle < 12.1 (`ojdbc8`, NC-014.3).
- [ ] T013 [P] **Etapa 10**. Access lectura y escritura (UCanAccess/Jackcess).
- [ ] T014 [P] **Etapa 10**. Excel (Apache POI, NC-014.4).

**Salida**: SC-001 por etapas: Db2 LUW, Informix y Oracle < 12.1 conectan sin clientes nativos en la Etapa 8; Teradata en la Etapa 9; Access y Excel en la Etapa 10. Cada driver con su ADR de lenguaje y su conformidad, integridad y `test-hardened`. La parte de integridad se cierra después de la Etapa 5 (ajustado 2026-12-29, segundo Analyze).

## Fase 3: Empaquetado — Etapa 8
- [ ] T015 Runtime `jlink` por plataforma en el bundle de Tauri y en el manifiesto de integridad (012 FR-014); `THIRD-PARTY-NOTICES` con las licencias Java (001 FR-027, NC-014.2).
- [ ] T016 Tope de heap atado al Load Governor (FR-006) y prueba de caída de la JVM sin afectar a otros motores (SC-003); incluye la prueba de procesos huérfanos de 012 S3 con el sidecar Java (cierre de `stdin` ⇒ la JVM muere). **Necesita** el Load Governor de la 007 (Etapa 4).

**Salida**: FR-005 y FR-006 demostrados; SC-003 (si la JVM falla, ningún motor que no la use se ve afectado); runtime firmado en el manifiesto de integridad.

## Reauditoría 2026-12-19 (NC-011.7)
- [ ] T022 **Etapa 8**. Implementar en el sidecar Java la ejecución mecánica de `pre_write` (antes de las filas; sirve igual a la re-migración y al borrado previo de `delta_apply`, solo 017 FR-011 (b); ajustado 2026-12-29, revisión independiente) y de `ledger_write` dentro de la transacción del lote y la emisión de `CommitState` al enviar el `COMMIT` y al recibir la respuesta (011 NC-011.7 y T033). Implementar también `LedgerProbe` (transacción que siempre se revierte, con tope; 011 NC-011.7) (RI-6). Los casos «ledger y lote en la misma transacción», «`CommitState`», «`pre_write` en la misma transacción», «lote vacío» (cero filas: corren `pre_write` y `ledger_write`, la fila queda con `row_count` = 0; RI-9) y «`LedgerProbe`» de la suite de conformidad pasan contra Java con los mismos vectores que Go y el driver TS. El sidecar no decide nada: ejecuta la sentencia que arma `engine`. **Salida**: la suite de conformidad con los cinco casos en verde contra Db2, Informix y Oracle < 12.1 (ajustado 2026-12-29, segundo Analyze, ER-31).

## Tercera auditoría 2026-12-21 (H-15)
- [ ] T023 **Etapa 8**. `Probe`, túnel SSH y CA del almacén del SO en el sidecar Java (011 FR-014, 003 FR-005 y FR-013, 003 T022): el túnel SSH aplica la política de *host key* de `core` recibida en `Connect` (test con clave cambiada, como 011 T028); el `Probe` recorre DNS, TCP, TLS y autenticación con la misma pila TLS de la migración; la CA del almacén del SO entra a la JVM como *trust store* adicional sin tocar el de la JVM del sistema. Depende de T005 y T007. **Salida**: casos de `Probe` y de túnel de la suite de conformidad en verde contra Java.

## Analyze de Spec-kit (2026-12-28, ADR-0030)
- [ ] T024 **Etapa 8**. `CopyChunk` en Java (NC-007.24, FR-001; AN-14): leer, convertir, escribir, *digest* L1, ledger y contrapresión en *streaming*, en `src/backend/drivers/jvm/`. Un solo lote y una sola transacción; el sidecar completa `row_count` y `source_range_digest` de `ledger_write` antes del `COMMIT` y ejecuta `pre_write`, si viene, en la misma transacción antes de las filas (011 NC-011.7). `CommitState{committed}` lleva `row_count` y `digest`. Depende de T005, T006, T022 y 011 T038 (mismo contrato); la selección de la ruta es de 007 T045. **Salida**: la suite de conformidad compara ruta directa y ruta normal contra Java con los mismos casos que Go (incluidos «`CopyChunk` completa el ledger» y «lote vacío» de 011 T033, RI-9) y la prueba de memoria con 10× filas no supera el tope (ajustado 2026-12-29, segundo Analyze, ER-09).

## Dependencias
Requiere la Etapa 4 (013, AN-32). Fase 0 → Fase 1 → Fase 2 (en el orden de entrega de NC-013.7 y de las etapas de arriba) → Fase 3. T006 depende del codificador de 008 (adelantado a la Etapa 3), T016 del Load Governor de 007 (Etapa 4) y T024 de 007 T045 y 011 T038 (Etapa 4).
