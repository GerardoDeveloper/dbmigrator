# Tareas: Drivers nativos Go/Rust

Formato: `[ID] [P?] [Historia] descripción`. `[P]` = paralelizable. Cada tarea incluye sus tests y documentación en el mismo commit (Art. VIII, IX).

## Fase 0: Verificación previa (bloquea todo lo demás)
- [ ] T001 [US2] Spike TLS: conectar a SQL Server 2008 R2 (VM, TLS 1.0) desde (a) el driver TS dentro del sidecar Node oficial y (b) un binario Go mínimo con `go-mssqldb` (`tlsmin=1.0`, `GODEBUG` de RSA kex). Registrar resultado en Windows y Linux. Responde R-1.
- [ ] T002 [P] [US2] Spike Oracle: conectar a 11g/12c con `node-oracledb` Thin, `godror` y `xo/oracle`; medir empaquetado de Instant Client en los 4 objetivos (NC-011.5).
- [ ] T003 [P] [US2] Spike MySQL 5.x y MongoDB 4.0 con los drivers Go fijados; registrar mínimos reales de `go-mssqldb`.
- [ ] T004 Registrar NC-011.1 a NC-011.6 (resueltas) en `docs/DECISIONS.md`.

## Fase 1: Documentación por función (antes de escribir sidecars)
- [ ] T010 [US3] Reglas ESLint (`jsdoc`/`tsdoc`) y `check:docs` para TS; baja el conteo a 0 en el código existente.
- [ ] T011 [P] [US3] Lints de Rust (`missing_docs`, `missing_docs_in_private_items`, `missing_errors_doc`, `missing_panics_doc`, `undocumented_unsafe_blocks`) y `cargo test --doc` (solo si hay ADR de excepción).
- [ ] T012 [US3] Verificador propio `go/ast` para funciones no exportadas + verificador de comentarios en `.proto`; conectar todo a `make verify`.
- [ ] T013 [US3] Agregar el punto «¿solo con su doc se puede usar esta función?» al checklist de code review (Anexo D).

## Fase 2: Protocolo y conformidad (US1, US2)
- [ ] T005 Definir `drivers/proto/driver.proto` (mensajes de `contracts/driver-protocol.md`) con documentación de cada campo.
- [ ] T006 Elegir formato definitivo (NC-011.4) y activar el verificador de rupturas en CI.
- [ ] T007 Cliente `src/infrastructure/driver-ipc/` + puerto `DriverTransport` (según NC-011.3) con supervisión (§15.4).
- [ ] T008 Suite `tests/conformance/` caja negra: vectores dorados de tipos, memoria acotada, cancelación, corte de red, secretos fuera de `argv`/entorno/`stderr`.
- [ ] T009 Enmendar la matriz de §4.2 y `depcruise` si NC-011.3 se aprueba.

## Fase 3: Primer sidecar — SQL Server legacy (US1, US2)
- [ ] T014 ADR `docs/adr/drivers/mssql.md` aplicando `decision-framework.md` (usar resultados de T001).
- [ ] T015 `drivers/go/` con `go.mod`, `govulncheck`, `README.md` y paquete `mssql`; pasa la suite de conformidad.
- [ ] T016 Integración con la feature 005: opciones de sesión, `TEXTSIZE`, `tlsmin`, NTLM; el sidecar no relaja TLS por su cuenta.
- [ ] T017 Empaquetado y firma del binario en Windows/Linux x64/ARM64 (coordinar con 001 Fase 15); SBOM.

## Fase 4: Resto de motores (cada uno con su ADR; no se migra lo que no falla un gate)
- [ ] T018 [P] ADR y, si procede, driver Oracle (según NC-011.5).
- [ ] T019 [P] ADR y, si procede, MySQL/MariaDB legacy.
- [ ] T020 [P] ADR y, si procede, MongoDB legacy (versión del driver fijada).
- [ ] T021 Revisión: confirmar con el usuario cuántos motores usan sidecar y si algún ADR dispara la excepción de Rust.

## Asignación por fortaleza (FR-012 a FR-015)
- [ ] T024 Spike de bombeo: SQL Server 2008 → PostgreSQL por ruta mixta (Go lee, TS escribe) frente a bombeo directo (Go lee y escribe con `pgx` COPY). Medir filas/s, CPU y memoria en una tabla ancha y una con LOBs; resultado al ADR de PostgreSQL.
- [ ] T025 Conjunto cerrado de operaciones del plan de conversión: esquema compartido (generado desde Zod), implementación Go y vectores dorados comunes TS/Go.
- [ ] T026 Codificación canónica y *digest* L1 en Go con los vectores dorados de 008 en `tests/golden/` (001 FR-028); la suite de conformidad falla ante cualquier diferencia de un byte.
- [ ] T027 `Probe` en el sidecar (DNS, TCP, TLS, autenticación) conectado al probador de la feature 003.
- [ ] T028 Túnel SSH en el sidecar con verificación de *host key* recibida en `Connect`; test con clave cambiada.
- [ ] T029 ADR de PostgreSQL según T024 (queda en TS salvo ganancia ≥ 1,5× filas/s o ≤ 0,5× CPU).
- [ ] T030 Autenticación integrada (NC-003.2, aprobada): `windows_integrated`, `kerberos` y `ntlm` de SQL Server (SSPI/Kerberos/NTLM) en el sidecar, probada contra un dominio de pruebas.

## Mantenimiento por agentes (NC-011.6)
- [ ] T031 Crear `drivers/go/CLAUDE.md` (comandos, convenciones, cómo correr la suite de conformidad y los vectores dorados) y fijar el toolchain en `go.mod`.
- [ ] T032 Gates obligatorios de fusión para Go y Rust (`golangci-lint`, `govulncheck`, `clippy -D warnings`, `cargo deny`) en CI.

## Pulido
- [ ] T022 `README.md` en cada directorio de motor y de sidecar enlazando su ADR.
- [ ] T023 Validar `quickstart.md` y registrar la salida de `make verify` en `docs/PROGRESS.md`.

## Dependencias
Fase 0 → 1 → 2 → 3 → 4. T010–T013 pueden empezar en paralelo con la Fase 0 porque no dependen de ningún driver.
