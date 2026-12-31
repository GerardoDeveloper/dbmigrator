# Tareas: Drivers en sidecars Go y Java

Formato: `[ID] [P?] [Historia] descripción`. `[P]` = paralelizable. Cada tarea incluye sus tests en el mismo commit (Art. VIII) y su documentación en la misma fusión (Art. IX, 1.12.1). Las etapas son las de `documentation/ROADMAP.md`; la feature completa cierra en la Etapa 3, salvo T010 (TypeScript), T011 y la parte de Rust de T012, T013 y T032 (Etapa 1) y lo marcado «Etapa 4» (SQL Server), «Etapa 8» o «Etapa 10» (ajustado 2026-12-29, segundo Analyze, ER-18).

## Fase 0: Verificación previa — Etapa 0
En Linux x64 no frena el resto: ADR-0011 a 0013 están aceptados con lo medido (Gerardo, 2026-12-29). La corrida contra SQL Server 2008 R2 real frena solo lo que la usa (T001, 005 T015; Etapa 4).

- [ ] T001 [US2] *(parcial: medido en Linux x64 con `go-mssqldb` y `GODEBUG=tlsrsakex=1`, ADR-0011 «Propuesto»; faltan Windows, ARM64 y la VM de SQL Server 2008 R2, de una persona — ver PROGRESS 2026-12-13)* Spike TLS: conectar a SQL Server 2008 R2 (VM, TLS 1.0) desde un binario Go mínimo con `go-mssqldb` (`tlsmin=1.0`, `GODEBUG` de RSA kex). Registrar resultado en Windows y Linux (x64 y ARM64). **Solo valida** que el sidecar Go cubre ese caso (R-1): SQL Server va entero a Go por NC-011.1, así que el resultado no decide si el sidecar hace falta; si falla en alguna plataforma, se registra la limitación con evidencia (SC-002).
- [ ] T002 [P] [US2] **Retirada: NC-014.3.** (Era el spike Oracle con `godror`, `xo/oracle` e Instant Client; Oracle 12.1+ va en TS con `oracledb` Thin y Oracle anterior a 12.1 en Java con `ojdbc8`, sin cliente nativo.) Se conserva el ID para no renumerar.
- [ ] T003 [P] [US2] *(parcial: hecho el punto (a), ADR-0012 «Propuesto»; (b) y (c) son de las Etapas 3 y 10 — ver PROGRESS 2026-12-13)* Spike de mínimos y versiones: (a) **Etapa 0**: mínimos reales de `go-mssqldb` y versión de Go; se fija Go 1.27.x en `src/backend/drivers/go/go.mod` y su directiva `toolchain`; (b) **Etapa 3**: MySQL 5.x con el driver Go fijado (alimenta T019); (c) **Etapa 10**: MongoDB 4.0 con el driver Go fijado (alimenta T020 y la feature 013).
- [ ] T004 Registrar NC-011.1 a NC-011.7 (resueltas) en `documentation/DECISIONS.md`.

**Salida**: ADR de cada spike en `documentation/DECISIONS.md`; SC-002 con evidencia (conecta en las 4 plataformas o limitación registrada).

## Fase 1: Documentación por función (antes de escribir sidecars) — Etapa 3 (la parte de TypeScript y la de Rust, Etapa 1)
`check:docs` es de 015 T008. Estas tareas solo aportan los verificadores por lenguaje (ajustado 2026-12-28, Analyze, AN-40).
- [x] T010 [US3] **Etapa 1** (paso 2 del orden del ROADMAP, con 015 T008). Verificador de TS para `check:docs`: reglas ESLint (`jsdoc`/`tsdoc`); baja el conteo a 0 en el código existente. Depende de 015 T008. **Salida**: una función TS sin documentar hace fallar `check:docs` (ajustado 2026-12-29, segundo Analyze, ER-18).
- [x] T011 [P] [US3] *(Etapa 1)* Lints de Rust para el shell y el PDF (`missing_docs`, `missing_docs_in_private_items`, `missing_errors_doc`, `missing_panics_doc`, `undocumented_unsafe_blocks`) y `cargo test --doc`. **Siempre aplican**: `src/backend/shell/` existe desde la Etapa 1 (012 FR-012); no dependen de ningún ADR de excepción porque Rust no se usa en drivers (NC-014.5).
- [ ] T012 [US3] *(parcial: hecha la parte de Rust)* Verificador propio `go/ast` para funciones no exportadas + verificador de comentarios en `.proto`; conectarlos al `check:docs` de 015 T008. La parte de Rust (conectar los lints de T011) es de la Etapa 1. El verificador de Javadoc lo entrega la 014 (FR-009).
- [ ] T013 [US3] *(el punto vale desde la Etapa 1, con el primer código Rust)* Agregar el punto «¿solo con su doc se puede usar esta función?» al checklist de code review (Anexo D).

**Salida**: SC-003 demostrado para TS, Go y Rust (0 funciones sin documentación; `make verify` falla al agregar una sin doc).

## Fase 2: Protocolo y conformidad (US1, US2) — Etapa 3
- [ ] T005 Definir `src/backend/drivers/proto/driver.proto` (mensajes de `contracts/driver-protocol.md`) con documentación de cada campo.
- [ ] T006 Confirmar Protobuf como formato (NC-011.4, resuelta) con el spike de esta tarea y activar el verificador de rupturas (`buf breaking`) en CI.
- [ ] T007 Cliente `src/backend/infrastructure/driver-ipc/` + puerto `DriverTransport` (NC-011.3, resuelta) con supervisión (§15.4).
- [ ] T008 Suite `tests/conformance/` caja negra: vectores dorados de tipos, memoria acotada, cancelación, corte de red, secretos fuera de `argv`/entorno/`stderr`. Crea también el proyecto `conformance` en `scripts/vitest-projects.ts`, porque hoy `tests/conformance` no tiene proyecto (ajustado 2026-12-29, tercer Analyze, TA-27).
- [ ] T009 Enmendar la matriz de §4.2 y `depcruise` con la arista `DriverTransport` (NC-011.3, resuelta).

**Salida**: FR-001 y FR-005 demostrados; SC-001 con la suite de conformidad pasando contra el sidecar Go de prueba y contra el driver TS; el sidecar muere al cerrarse `stdin` (criterio de la Etapa 3).

## Fase 3: Primer sidecar — SQL Server (US1, US2)
- [ ] T014 **Etapa 4**. ADR `documentation/adr/drivers/mssql.md` aplicando `decision-framework.md` (usar resultados de T001).
- [ ] T015 **Etapa 4**. `src/backend/drivers/go/` con `go.mod`, `govulncheck`, `README.md` y paquete `mssql`; pasa la suite de conformidad. El esqueleto del sidecar (módulo, servidor del protocolo, cierre por `stdin`) se entrega en la Etapa 3 para cumplir su criterio de salida; el paquete `mssql` va en la Etapa 4.
- [ ] T016 **Etapa 4**. Integración con la feature 005: opciones de sesión, `TEXTSIZE`, `tlsmin`, NTLM; el sidecar no relaja TLS por su cuenta.
- [ ] T017 **Etapa 4**. Empaquetado y firma del binario en Windows/Linux x64/ARM64 (coordinar con 001 Fase 7, empaquetado, firma y release); SBOM.

**Salida**: SC-002 y las historias 1 y 2 demostradas con SQL Server 2008 R2 en `test-hardened`; FR-011 cubierto (binario firmado con SBOM).

## Fase 4: Resto de motores (cada uno con su ADR; no se migra lo que no falla un gate)
- [ ] T018 [P] ADR de Oracle según NC-014.3: 12.1+ en TS con `oracledb` Thin (**Etapa 3**); anterior a 12.1 en Java con `ojdbc8` (**Etapa 8**, feature 014 T012).
- [ ] T019 [P] **Etapa 3**. ADR y, si procede, MySQL/MariaDB legacy (usa el resultado de T003b).
- [ ] T020 [P] **Etapa 10**. ADR y, si procede, MongoDB legacy (versión del driver fijada; usa T003c). Se coordina con las tareas «MongoDB: …» de la 013.
- [ ] T021 **Retirada: obsoleta por NC-014.5.** (Era «confirmar con el usuario si algún ADR dispara la excepción de Rust»; Rust no se usa para drivers y no hay excepción posible.) Se conserva el ID.

**Salida**: FR-002 y FR-010 demostrados: cada motor con driver tiene un ADR completo y una sola implementación activa.

## Asignación por fortaleza (FR-012 a FR-015)
- [x] T024 **Etapa 0**. Spike de bombeo: SQL Server 2008 → PostgreSQL por ruta mixta (Go lee, TS escribe) frente a bombeo directo (Go lee y escribe con `pgx` COPY). Medir filas/s, CPU y memoria en una tabla ancha y una con LOBs; resultado al ADR de PostgreSQL.
- [ ] T025 **Etapa 3**. Conjunto cerrado de operaciones del plan de conversión: esquema compartido (generado desde Zod), implementación Go y vectores dorados comunes TS/Go.
- [ ] T026 **Etapa 3**. Codificación canónica y *digest* L1 en Go con los vectores dorados de 008 en `tests/golden/` (001 FR-028; 008 T002/T004/T006 adelantadas a esta etapa); la suite de conformidad falla ante cualquier diferencia de un byte.
- [ ] T027 **Etapa 3**. `Probe` en el sidecar (DNS, TCP, TLS, autenticación) conectado al probador de la feature 003.
- [ ] T028 **Etapa 3**. Túnel SSH en el sidecar con verificación de *host key* recibida en `Connect`; test con clave cambiada.
- [ ] T029 **Etapa 3**. ADR de PostgreSQL según T024 (queda en TS salvo ganancia ≥ 1,5× filas/s o ≤ 0,5× CPU).
- [ ] T030 **Etapa 4**. Autenticación integrada (NC-003.2, aprobada): `windows_integrated`, `kerberos` y `ntlm` de SQL Server (SSPI/Kerberos/NTLM) en el sidecar, probada contra un dominio de pruebas.

**Salida**: FR-013 (SC-001: bytes idénticos TS y Go contra `tests/golden/`), FR-014 y FR-015 demostrados; SC-004 con el test de memoria de 10×.

## Mantenimiento por agentes (NC-011.6) — Etapa 3
- [ ] T031 Crear `src/backend/drivers/go/CLAUDE.md` (comandos, convenciones, cómo correr la suite de conformidad y los vectores dorados) y fijar el toolchain en `go.mod` (Go 1.27.x, T003). La guía de `src/backend/drivers/jvm/` la crea la 014 (FR-010).
- [ ] T032 *(la parte de Rust, Etapa 1: hecha)* Gates obligatorios de fusión en CI: Go (`golangci-lint`, `govulncheck`), Rust del shell (`clippy -D warnings`, `cargo deny`) y Java (compilación con advertencias como error, análisis estático, verificación de vulnerabilidades de dependencias y Javadoc; los activa la 014 FR-010 en la Etapa 8, pero el trabajo de CI se declara aquí para que los tres lenguajes tengan el mismo contrato).

**Salida**: NC-011.6 demostrada: un PR que rompe un gate de Go o de Rust no se puede fusionar; los gates de Java quedan declarados y se activan con la 014.

## Reauditoría 2026-12-19 (NC-011.7, hallazgos 1 y 37)
- [ ] T033 **Etapa 3**. Contrato del lote y del ledger en el protocolo (NC-011.7): en `WriteBatch`, bloque `batch{run_id, batch_id, idempotency_key, key_range, row_count, digest}` y `ledger_write`; en `CopyChunk`, el mismo bloque sin `row_count` ni `digest`, y `ledger_write` con los parámetros con nombre `row_count` y `source_range_digest`, que completa el sidecar; en `WriteBatch` y `CopyChunk`, `pre_write` opcional (sentencia parametrizada que se ejecuta en la misma transacción, antes de las filas; ER-31; la usan el borrado de una re-migración y el borrado previo de las filas en conflicto de un lote de `delta_apply`, solo 017 FR-011 (b); ajustado 2026-12-29, revisión independiente); mensaje `CommitState{batch_id, state}` en `driver.proto` (T005), que en `CopyChunk` lleva `row_count` y `digest` cuando `state` es `committed`, con documentación de cada campo. Tests primero en la suite de conformidad (T008): «ledger y lote en la misma transacción» (se corta entre las filas y el ledger y no queda ninguno de los dos), «`CommitState`» (`not_sent` → `sent_unacked` → `committed` o `rolled_back`, con la respuesta del `COMMIT` perdida) y «`CopyChunk` completa el ledger» (la fila del ledger queda con el `row_count` y el `source_range_digest` de lo que leyó el sidecar, antes del `COMMIT`) y «`pre_write` en la misma transacción» (se corta antes del `COMMIT` y las filas que iba a borrar siguen ahí). Suma el caso «lote vacío»: cero filas, corren `pre_write` y `ledger_write` y la fila queda con `row_count` = 0, en `WriteBatch` y `CopyChunk` (RI-9). Suma los mensajes `LedgerProbe{idempotency_key, probe_statement, timeout_ms}` y `LedgerProbeResult{state: exists | absent | unknown}` en `driver.proto` y su caso: clave presente, ausente y `COMMIT` retenido que vence el tope, sin dejar filas nuevas (RI-6). **Salida**: los seis casos en verde contra un sidecar de prueba (doble). En la Etapa 4 corren contra Go (T034 y T038) y contra el driver TS (007 T035) (ajustado 2026-12-29, segundo Analyze, ER-09 y ER-19).
- [ ] T034 **Etapa 4**. Implementar en el sidecar Go la ejecución mecánica de `pre_write` (antes de las filas; sirve igual a la re-migración y al borrado previo de `delta_apply`, solo 017 FR-011 (b); ajustado 2026-12-29, revisión independiente) y de `ledger_write` dentro de la transacción del lote y la emisión de `CommitState` al enviar el `COMMIT` y al recibir la respuesta (paquete `mssql` primero; después, cada motor Go según su etapa). Implementa también `LedgerProbe` (transacción que siempre se revierte, con tope) (RI-6). El sidecar no decide nada: ejecuta la sentencia que arma `engine` (007 T030 y T035). Esta tarea es dueña de `pre_write`, `ledger_write`, `CommitState` y `LedgerProbe` en Go; el lado TS (drivers TS) es de 007 T035. **Salida**: los casos de T033 para `WriteBatch` y el de `LedgerProbe` en verde contra Go con SQL Server 2008 R2 en `test-hardened` (el de `CopyChunk` lo cierra T038) (ajustado 2026-12-29, segundo Analyze, ER-19).
- [ ] T035 **Etapa 4, antes de cerrarla**. Volver a medir `GODEBUG=tlsrsakex` y `x509negativeserial` (L-005) con el toolchain fijado en `docker/dev/tools.lock` (Go 1.27.5) contra los motores legacy de la Etapa 4, y actualizar el ADR-0012 con el resultado (qué `GODEBUG` hace falta, si alguno ya no sirve y la fecha de la medición). **Salida**: ADR-0012 con la medición sobre Go 1.27.5.

## Tercera auditoría 2026-12-21 (H-01)
- [ ] T036 **Etapa 4**. Instancia dedicada de `dbm-driver-go` para el TLS heredado de SQL Server (NC-005.5; FR-004; depende de T016 y de T035): `engine` lanza el sidecar con `GODEBUG=tlsrsakex=1` (y `x509negativeserial=1` si la medición de T035 lo exige) solo en el entorno de ese proceso, con `tlsmin=1.0` en el DSN, y solo para los perfiles con `tls.allowLegacyProtocols`. Test primero: otra conexión del mismo Run, en la instancia normal, rechaza el intercambio de clave RSA. Cubre 005 US1 AC3 y AC4.

## Analyze de Spec-kit (2026-12-28, ADR-0030)
- [ ] T037 **Etapa 4**. Certificado fijado en Go (NC-005.2; AN-23): campo de la huella SHA-256 en `Connect` (`driver.proto`) y verificación exacta del certificado del servidor en el sidecar; nunca `trustServerCertificate`. Archivos: `src/backend/drivers/proto/driver.proto`, `src/backend/drivers/go/` (paquete `mssql`). Depende de T005 y T015; el campo del perfil es de 005 T017. **Salida**: contra SQL Server 2008 R2 en `test-hardened`, la huella correcta conecta sin activar TLS 1.0/1.1 y otra huella falla antes de autenticar.
- [ ] T038 **Etapa 4**. `CopyChunk` en Go (NC-007.24, FR-013; AN-14): leer, convertir, escribir, *digest* L1, ledger y contrapresión en *streaming*, en `src/backend/drivers/go/`. Cada `CopyChunk` es un solo lote y una sola transacción; el sidecar completa `row_count` y `source_range_digest` de `ledger_write` antes del `COMMIT` y, si viene `pre_write`, la ejecuta en la misma transacción antes de las filas (NC-011.7). `CommitState{committed}` lleva `row_count` y `digest`. No se usa con `append` ni `upsert` sobre una tabla preexistente, ni con `delta_apply`. Depende de T025, T026, T033 y T034; la selección de la ruta es de 007 T045, que no la elige sin ledger. **Salida**: la suite de conformidad compara ruta directa y ruta normal (mismos bytes y *digests*), los casos «`CopyChunk` completa el ledger» y «lote vacío» (RI-9) de T033 en verde contra Go y la prueba de memoria con 10× filas no supera el tope (ajustado 2026-12-29, segundo Analyze, ER-09).

## Pulido — Etapa 3
- [ ] T022 `README.md` en cada directorio de motor y de sidecar enlazando su ADR.
- [ ] T023 Validar `quickstart.md` y registrar la salida de `make verify` en `documentation/PROGRESS.md`.

**Salida**: FR-008 cubierto y `make verify` en verde con su salida real en `documentation/PROGRESS.md`; criterios de salida de la Etapa 3 cumplidos para esta feature.

## Dependencias
Fase 0 → 1 → 2 → 3 → 4. T010–T013 pueden empezar en paralelo con la Fase 0 porque no dependen de ningún driver; la parte de Rust va en la Etapa 1 (con 012 Fase 1) y T010 va en la Etapa 1, con 015 T008, antes que la parte de Rust (ajustado 2026-12-29, segundo Analyze, ER-18). T037 y T038 van en la Etapa 4, con 005 T017 y 007 T045.
