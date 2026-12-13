# Tareas: Motores ampliados

**Entrada**: `spec.md`, `plan.md`, `research.md` · Prerrequisito: v1 entregada; marco de decisión de la 011 vigente.

## Fase 0: Decisiones
- [ ] T001 Registrar NC-013.1 a NC-013.7 (resueltas) en `docs/DECISIONS.md`.
- [ ] T002 *(Retirada por NC-014.5: no hay binario Go nativo; el sidecar Java es la feature 014.)*

## Fase 1: Nube (v1.1, US1)
- [ ] T003 [P] Modelo `ServiceProfile` y perfiles `aws-rds`, `aws-aurora`, `azure-sql-database`, `azure-sql-mi`, `azure-postgresql`, `azure-mysql`, `gcp-cloud-sql`, `aws-rds-db2`.
- [ ] T004 [P] Autenticación por token: IAM de AWS (PostgreSQL/MySQL) y Microsoft Entra ID (SQL Server vía `go-mssqldb`, PostgreSQL/MySQL de Azure), con renovación y sin persistencia (FR-004).
- [ ] T005 Restricciones emuladas en tests de contrato (sin superusuario, sin respaldo nativo, CA propias) y corrida real mensual (NC-013.6). Para `aws-rds` y `aws-aurora`, las llamadas a las APIs de AWS (descubrimiento de instancias, token IAM) se prueban contra AWS Emulator (015 FR-026); las restricciones del motor siguen en los contenedores endurecidos.

## Fase 2: Db2, Informix y SAP ASE (v2.0, US2–US3)
- [ ] T006 ADR de driver de Db2/Informix con los gates de la 011 (hipótesis: Java JCC e Informix JDBC, feature 014).
- [ ] T007 Plugins `db2` (LUW, z/OS, IBM i; licencia Db2 Connect, NC-013.5) e `informix`, con mapeo de tipos; plano de datos en el sidecar Java (014 T008–T009).
- [ ] T008 ADR y plugin `sybase-ase` con jConnect (NC-013.1; 014 T010).

## Fase 3: Firebird, SAP HANA y Teradata (v2.1, US4)
- [ ] T009 [P] ADR y plugin `firebird` (hipótesis: Go puro `firebirdsql`).
- [ ] T010 [P] ADR y plugin `hana` (hipótesis: Go puro `go-hdb`).
- [ ] T011 [P] ADR y plugin `teradata` con Teradata JDBC descargado a pedido (NC-013.4; 014 T011).

## Fase 4: Formatos de escritorio (v2.2, US5)
- [ ] T012 *Capability* `fileBased`: conexión por ruta, bloqueo de archivo, copia de solo lectura como *snapshot* (FR-005).
- [ ] T013 [P] Plugin `access`: lectura y escritura en todas las plataformas (NC-013.3; 014 T013).
- [ ] T014 [P] Plugin `dbf` (dBase/FoxPro, memo y página de códigos) con ADR de librería.
- [ ] T015 [P] Plugin `excel` (Apache POI, 014 T014): hojas como tablas, inferencia de tipos confirmada por el usuario, reparto por límite de filas (FR-006).

## Transversal
- [ ] T016 Ampliar `tests/golden/` y la codificación canónica con los tipos nuevos (FR-010).
- [ ] T017 Matriz de pruebas: mínimo y máximo de cada rango declarado (NC-004.5); insignia «experimental» hasta pasarla.
- [ ] T018 Ayuda por motor y por código de error nuevo (010 FR-010).

## Dependencias
Fase 0 → Fase 1 (puede entregarse sola, v1.1) → Fases 2, 3 y 4 en el orden de NC-013.7. T016–T018 acompañan a cada motor.
