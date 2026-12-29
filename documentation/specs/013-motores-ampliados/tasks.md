# Tareas: Motores ampliados

**Entrada**: `spec.md`, `plan.md`, `research.md` · **Prerrequisitos** (según `documentation/ROADMAP.md`): la Etapa 7 (nube) requiere cerrada la Etapa 6; la Etapa 8 (Db2, Informix, SAP ASE, Oracle < 12.1) requiere la Etapa 4 y la feature 014 (ajustado 2026-12-28, Analyze, AN-32) y puede adelantarse a la 6 y la 7, salvo dos partes: el perfil `aws-rds-db2` de T007 espera a T003 (Etapa 7) y la ayuda de T018 espera a 010 T014 (Etapa 6) (ajustado 2026-12-29, tercer Analyze, TA-30); la Etapa 9 (Firebird, HANA, Teradata) requiere cerradas las Etapas 5 y 8; la Etapa 10 (formatos de escritorio y MongoDB) requiere la Etapa 9. Marco de decisión de la 011 vigente.

## Fase 0: Decisiones — Etapa 0
- [ ] T001 Registrar NC-013.1 a NC-013.8 (resueltas) en `documentation/DECISIONS.md`.
- [ ] T002 *(Retirada por NC-014.5: no hay binario Go nativo; el sidecar Java es la feature 014.)*

## Fase 1: Nube (v1.1, US1) — Etapa 7
- [ ] T003 [P] Modelo `ServiceProfile` y perfiles `aws-rds`, `aws-aurora`, `azure-sql-database`, `azure-sql-mi`, `azure-postgresql`, `azure-mysql`, `gcp-cloud-sql`. El perfil `aws-rds-db2` es de la **Etapa 8**: se implementa junto con Db2 (T007), porque necesita el sidecar Java.
- [ ] T004 [P] Autenticación por token: IAM de AWS (PostgreSQL/MySQL) y Microsoft Entra ID (SQL Server vía `go-mssqldb`, PostgreSQL/MySQL de Azure), con renovación y sin persistencia (FR-004). **Salida**: con una renovación que falla, el Run queda `paused`, avisa y no se clasifica como error (caso límite de la spec) (ajustado 2026-12-29, tercer Analyze, TA-34).
- [ ] T005 Restricciones emuladas en tests de contrato (sin superusuario, sin respaldo nativo, CA propias) y corrida real mensual (NC-013.6). Para `aws-rds` y `aws-aurora`, las llamadas a las APIs de AWS (descubrimiento de instancias, token IAM) se prueban contra AWS Emulator (015 FR-026); las restricciones del motor siguen en los contenedores endurecidos. **Entregable de la corrida mensual**: un script o infraestructura como código (`infra/cloud-monthly/`, propuesto) que crea las instancias de cada servicio, corre la matriz de contrato y **las destruye siempre** (también si la corrida falla), con un tope de costo por corrida y por mes (alarma de presupuesto en cada cuenta) y un registro de recursos creados y destruidos. **Es el único uso permitido de una nube real y lo ejecuta una persona**, con sus cuentas y su aprobación explícita previa (CLAUDE.md prohíbe a los agentes usar AWS real); el agente solo escribe y prueba el script contra el emulador.

**Salida**: SC-001 para los perfiles de nube: tests de contrato con las restricciones emuladas en cada PR y la primera corrida real mensual aprobada por la persona responsable (Etapa 7, hito v1.1).

## Fase 2: Db2, Informix y SAP ASE (v2.0, US2–US3) — Etapa 8
- [ ] T006 ADR de driver de Db2/Informix con los gates de la 011 (hipótesis: Java JCC e Informix JDBC, feature 014).
- [ ] T007 Plugins `db2` (LUW, z/OS, IBM i; licencia Db2 Connect, NC-013.5) e `informix`, con mapeo de tipos; plano de datos en el sidecar Java (014 T008–T009); perfil de servicio `aws-rds-db2`. Depende del modelo `ServiceProfile` de T003 (ajustado 2026-12-29, segundo Analyze). Solo el perfil `aws-rds-db2` espera a T003 (Etapa 7); el resto puede adelantarse. La Etapa 8 puede cerrar sin ese perfil si la 7 no cerró: pasa a la salida de la Etapa 7 y la casilla se marca recién ahí (ajustado 2026-12-29, tercer Analyze, TA-30).
- [ ] T008 ADR y plugin `sybase-ase` con jConnect (NC-013.1; 014 T010).

**Salida**: historias 2 y 3 demostradas; SC-003 (la ausencia del *jar* del usuario o una falla de la JVM no impide usar otro motor); Db2 z/OS e IBM i probados en el runner propio (Etapa 8, hito v2.0). Oracle anterior a 12.1 lo cubre 014 T012 en esta misma etapa. El perfil `aws-rds-db2` y la ayuda pueden quedar para la salida de la Etapa 7 o 6 (ROADMAP, Etapa 8) (ajustado 2026-12-29, tercer Analyze, TA-30).

## Fase 3: Firebird, SAP HANA y Teradata (v2.1, US4) — Etapa 9
- [ ] T009 [P] ADR y plugin `firebird` (hipótesis: Go puro `firebirdsql`).
- [ ] T010 [P] ADR y plugin `hana` (hipótesis: Go puro `go-hdb`).
- [ ] T011 [P] ADR y plugin `teradata` con Teradata JDBC descargado a pedido (NC-013.4; 014 T011).

**Salida**: historia 4 demostrada: los tres motores pasan conformidad, integridad y `test-hardened`; Teradata con su prueba en el entorno propio documentado (Etapa 9, hito v2.1).

## Fase 4: Formatos de escritorio (v2.2, US5) — Etapa 10
- [ ] T012 *Capability* `fileBased`: conexión por ruta, bloqueo de archivo, copia de solo lectura como *snapshot* (FR-005).
- [ ] T013 [P] Plugin `access`: lectura y escritura en todas las plataformas (NC-013.3; 014 T013).
- [ ] T014 [P] Plugin `dbf` (dBase/FoxPro, memo y página de códigos): ADR de librería y de lenguaje con los gates de la 011 (FR-008).
- [ ] T015 [P] Plugin `excel` (Apache POI, 014 T014): hojas como tablas, inferencia de tipos confirmada por el usuario, reparto por límite de filas (FR-006).
- [ ] T026 [P] dBase/FoxPro: driver con lectura y escritura de `.dbf`, archivos memo (`.dbt`/`.fpt`) y página de códigos declarada o elegida con vista previa; vectores dorados propios y suite de conformidad, integridad y `test-hardened` (US5, caso límite de página de códigos).

**Salida**: historia 5 demostrada: migración de archivos a cualquier base y de vuelta donde el formato lo permita (Etapa 10, hito v2.2 junto con MongoDB).

## Fase 5: MongoDB (FR-011) — Etapa 10
- [ ] T019 MongoDB: ADR de driver `documentation/adr/drivers/mongodb.md` con el marco de la 011 (G1–G5; lenguaje: Go, a confirmar con el ADR (013 T019); versión del driver fijada, MongoDB ≤ 4.0 incluido según T003c de la 011).
- [ ] T020 MongoDB: plugin y driver con **origen y destino** (lectura por cursor con contrapresión, escritura por lotes, introspección de colecciones e índices, `capabilities`), según el lenguaje del ADR de T019.
- [ ] T021 MongoDB: tipo canónico `document` (NC-004.6) en el dominio y en la matriz de tipos (004), con el mapeo a columnas o a JSON/`document` en cada destino y su aviso de pérdida.
- [ ] T022 MongoDB: codificación canónica de `document` en 008 (`documentation/CANONICAL_ENCODING.md`; orden de claves, tipos BSON, `ObjectId`, decimal128, fechas) en TS y en el lenguaje del driver.
- [ ] T023 MongoDB: vectores dorados de `document` y de los tipos BSON en `tests/golden/`.
- [ ] T024 MongoDB: suite de conformidad de la 011, validación de integridad L0–L7 (008) y pruebas de migración en `test-hardened` (TLS obligatorio, usuario con mínimo privilegio, auditoría activa).

**Salida**: FR-011 demostrado: MongoDB pasa conformidad, integridad y `test-hardened` como origen y como destino, con su mapeo documental (Etapa 10, hito v2.2: sistema completo).

## Transversal — acompaña a cada motor en su etapa
- [ ] T016 Ampliar `tests/golden/` y la codificación canónica con los tipos nuevos (FR-010).
- [ ] T017 Matriz de pruebas: mínimo y máximo de cada rango declarado (NC-004.5); insignia «experimental» hasta pasarla.
- [ ] T018 Ayuda por motor y por código de error nuevo (010 FR-010), con **test de CI** que falla si un código de error de un motor ampliado no tiene su entrada de ayuda en `src/frontend/assets/help/es/errores/` (y viceversa), y test de axe del panel de ayuda con los textos nuevos. La ayuda espera a 010 T014 (Etapa 6) aunque la Etapa 8 se adelante: en ese caso pasa a la salida de la Etapa 6 y la casilla se marca recién ahí (ajustado 2026-12-29, tercer Analyze, TA-30).

- [ ] T027 Cada motor ampliado declara `transactionalWrites` y `supportsLedger` (NC-013.8, NC-004.11) con su caso de contract test; Excel como destino con archivo temporal y renombrado final; MongoDB con réplica con lotes acotados por `MONGO_TXN_MAX_BYTES` y `MONGO_TXN_MAX_MS`. Acompaña a cada motor en su etapa.

**Salida**: SC-002 demostrado: ningún motor nuevo se declara soportado sin su ADR, su suite de contrato y su fila en la matriz.

## Dependencias
Fase 0 → Fase 1 (puede entregarse sola, v1.1) → Fases 2, 3, 4 y 5 en el orden de NC-013.7 (Etapas 8, 9, 10). La Fase 2 (Etapa 8) requiere la Etapa 4 y la feature 014; puede adelantarse a las Etapas 6 y 7, salvo el perfil `aws-rds-db2` de T007 (espera a T003) y la ayuda de T018 (espera a 010 T014) (ajustado 2026-12-29, tercer Analyze, TA-30). T016–T018 acompañan a cada motor.
