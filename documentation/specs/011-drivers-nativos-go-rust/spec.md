# Especificación de Feature: Drivers en sidecars Go y Java, decisión por motor y documentación por función

> El nombre de la carpeta `011-drivers-nativos-go-rust` es histórico: Rust no se usa para drivers (Art. XII, NC-014.5). Los drivers son TypeScript, Go o Java, según `asignacion-de-lenguajes.md`.

**Rama de feature**: `011-drivers-nativos-go-rust`
**Creada**: 2026-12-12
**Estado**: Borrador — **feature añadida después de la conversión; no existe en el spec original v5.1.0** (extiende §2.2, §7.1 y FR-006 de 001)
**Entrada**: pedido del usuario: investigar los drivers más maduros para bases legacy y el lenguaje en que están escritos; permitir que el agente decida por motor entre TypeScript y un sidecar (Go o Java); revisar la arquitectura para mantenibilidad; exigir documentación en cada función.

> Evidencia: `research.md`. Método de decisión: `decision-framework.md`. Revisión: `architecture-review.md`. Contrato: `contracts/driver-protocol.md`. Documentación: `documentation-standard.md`.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia 1 — Elegir el lenguaje del driver con criterio y evidencia (P1)
Como responsable del producto quiero que, para cada motor, el agente compare TS y los sidecars Go y Java con los mismos *gates* y puntaje y deje un ADR, para que la elección sea defendible y revisable.

**Prueba independiente**: para SQL Server legacy el agente produce `documentation/adr/drivers/mssql.md` completo (gates G1–G5 con enlaces a evidencia, puntaje, desempate).

**Escenarios**:
1. **Dado** un motor sin ADR, **cuando** el agente va a escribir su driver, **entonces** primero completa el ADR; sin ADR `verify` falla (`check:forbidden`).
2. **Dado** un driver que falla un gate, **cuando** se evalúa, **entonces** queda eliminado aunque tenga el mejor puntaje.
3. **Dado** que el mejor sidecar (Go o Java) supera a TS por 10 puntos o menos, y TS pasó todos los gates, **cuando** se desempata, **entonces** se elige TS y se registra por qué (el costo de un proceso y un protocolo extra es real). Entre sidecars, Go es el valor por defecto si existe un driver Go puro, oficial o mantenido; Java cuando el driver de referencia del fabricante es JDBC tipo 4 y el de Go requiere cgo, cliente nativo, está archivado o no existe (`decision-framework.md`, Paso 3).
4. **Dado** un motor que funciona en TS sin fallar gates, **cuando** se aplica el marco, **entonces** no se migra.

### Historia 2 — Conectar a un motor legacy con un sidecar (P1)
Como operador quiero migrar desde un SQL Server 2008 R2 con TLS 1.0 sin cambiar la configuración de mi equipo.

**Prueba independiente**: la suite de conformidad pasa contra el sidecar Go y contra el driver TS con los mismos casos; la conexión legacy respeta las condiciones de la feature 005.

**Escenarios**:
1. **Dado** el modo heredado desactivado, **cuando** el servidor solo habla TLS 1.0, **entonces** falla con el diagnóstico de 005 y el sidecar no relaja TLS por su cuenta.
2. **Dado** el modo heredado activado bajo las condiciones de 005, **cuando** se conecta, **entonces** funciona en Windows y Linux (x64 y ARM64) con igual resultado.
3. **Dado** que el sidecar muere a mitad de una escritura, **cuando** el supervisor lo detecta, **entonces** el resultado se clasifica `commit_uncertain`/`recovery_required`, sin reintento automático.

### Historia 3 — Entender y mantener el código (P1)
Como desarrollador que llega al proyecto quiero que cada función diga qué garantiza, qué exige y cómo falla.

**Prueba independiente**: `make verify` falla al agregar una función sin documentación en TS, Go, Java y Rust (Rust solo en el shell y el PDF).

**Escenarios**:
1. **Dado** una función privada sin doc, **cuando** corre `check:docs`, **entonces** falla con archivo y línea.
2. **Dado** un ejemplo `///` o TSDoc que no compila, **cuando** corre su test de doc, **entonces** falla.
3. **Dado** un PR, **cuando** se revisa, **entonces** el checklist pregunta si un desarrollador nuevo usaría la función solo con su doc.

## Requisitos *(obligatorio)*

- **FR-001**: Existe un protocolo versionado entre `engine-host` y los sidecars (`contracts/driver-protocol.md`) y una suite de conformidad caja negra única para todos los lenguajes.
- **FR-002**: Cada motor tiene un ADR de lenguaje con gates G1–G5, puntaje y condición de revisión antes de implementarse su driver.
- **FR-003**: Go es el sidecar por defecto cuando hay driver Go puro; Java cuando el driver de referencia del fabricante es JDBC tipo 4 (feature 014, ADR-0003). Rust no es sidecar de drivers.
- **FR-004**: Se permiten como máximo dos lenguajes de sidecar y un binario por lenguaje; de cada binario puede haber una o más instancias en ejecución (por ejemplo, una instancia dedicada con `GODEBUG` propio para el TLS heredado de SQL Server, NC-005.5).
- **FR-005**: Las credenciales solo viajan en `Connect`; ni `argv`, ni entorno, ni `stderr`, ni archivos. La imposibilidad de garantizar el borrado de memoria se documenta como limitación.
- **FR-006**: Los sidecars no contienen lógica de negocio, no reintentan y no escriben en `trace.db`.
- **FR-007**: Toda función, método y *closure* con nombre (público o privado) en TS, Go, Java y Rust lleva documentación según `documentation-standard.md`, y `check:docs` forma parte de `make verify`.
- **FR-008**: Cada directorio de motor y de sidecar tiene `README.md` con propósito, límites, enlace a su ADR y comando de pruebas.
- **FR-009**: El protocolo preserva `bigint`, decimales, fechas sin zona, binarios y codificación de texto sin pasar por flotante (Art. III).
- **FR-010**: Un motor tiene **una** implementación activa de driver; no coexisten TS y sidecar para el mismo motor y versión.
- **FR-011**: La cadena de suministro de cada sidecar usa dependencias bloqueadas (lockfile), análisis de vulnerabilidades en CI, SBOM y binarios firmados junto con la app.
- **FR-012**: Cada responsabilidad se asigna según `asignacion-de-lenguajes.md`; las decisiones (estrategia, mapeo, reintentos, clasificación) quedan en TypeScript.
- **FR-013**: El sidecar Go implementa el bombeo directo (`CopyChunk`) con plan de conversión declarativo de conjunto cerrado y *digest* L1 con la codificación canónica de 008; TS, Go y Java (y el PDF en Rust para el modelo del reporte) comparten vectores dorados y la suite de conformidad los compara. Cuándo se usa el bombeo directo lo fija NC-007.24 (ajustado 2026-12-28, Analyze, AN-14).
- **FR-014**: Para motores atendidos por un sidecar (Go o Java), el sondeo de conexión (`Probe`) y el túnel SSH se ejecutan en el sidecar; la política de *host keys* se decide y guarda en `core`. En el sidecar Java el túnel SSH aplica la misma política y la CA del almacén del SO entra a la JVM (H-15; 014 T023).
- **FR-015**: La autenticación integrada de Windows (NC-003.2, aprobada para v1) se implementa para SQL Server en el sidecar Go (`go-mssqldb`: SSPI en Windows; Kerberos o NTLM en Linux), sin credenciales en disco salvo *keytab* elegido por el usuario.

## Criterios de éxito

- **SC-001**: La suite de conformidad pasa al 100 % en todos los drivers activos, con los mismos casos.
- **SC-002**: La conexión a SQL Server 2008 R2 con TLS legacy funciona en las 4 plataformas objetivo o queda registrada como limitación con evidencia.
- **SC-003**: 0 funciones sin documentación según `check:docs`; 0 ejemplos de doc que no compilan.
- **SC-004**: Migrar 10× la memoria del sidecar no excede su tope (O(1)).

## Casos límite

- El driver TS y el mejor sidecar quedan a 10 puntos o menos: TS (desempate). Entre Go y Java con driver Go puro disponible: Go.
- Un driver o su licencia cambian de versión o de condiciones (por ejemplo, el JDBC de un fabricante): la condición de revisión del ADR dispara una nueva evaluación.
- Un sidecar viejo con una app nueva: el host rechaza por `protocol_version`.
- Servidor con versión anterior a la declarada en `engine_versions_tested`: se avisa «no probado», no se promete soporte.

## Aclaraciones (todas resueltas)

- [RESUELTO 2026-12-12: NC-011.1 — **SQL Server entero (todas las versiones) va al sidecar Go**: un solo driver, autenticación integrada (NC-003.2) y misma pila TLS para 2008 y para versiones modernas. El resto sigue en TypeScript salvo que falle un gate (candidatos a evaluar: MongoDB ≤ 4.0, MySQL 5.x; Oracle quedó cerrado por NC-014.3). PostgreSQL pasa a Go solo por la regla de bombeo (T024/T029). El plugin `mssql` en TS conserva DDL, mapeo y *capabilities*; su plano de datos usa el protocolo de la 011.]
- [RESUELTO 2026-12-12, revisada 2026-12-13 por pedido del usuario (feature 015): NC-011.2 — **Código en inglés; comentarios y documentación del código en español de Argentina (`es-AR`, con voseo)**, simples, claros y cortos. La interfaz y los reportes usan el mismo idioma (`es-AR`, NC-010.2).]
- [RESUELTO 2026-12-12 (opción recomendada): NC-011.3 — Sí: se agrega `application/ports/DriverTransport` y su adaptador `infrastructure/driver-ipc`, inyectado desde el composition root a los plugins que usan sidecar (ver NC-004.10). La matriz de §4.2 se amplía con esa arista.]
- [RESUELTO 2026-12-12 (opción recomendada): NC-011.4 — **Protobuf** para el protocolo `engine` ⇄ drivers: esquemas en `src/backend/drivers/proto`, detección de rupturas en CI (`buf breaking`) y generación para TS y Go. Entre procesos TS (`core` ⇄ `engine`) siguen los mensajes JSON con Zod (012 FR-005). Se confirma con el spike T006.]
- [RESUELTO 2026-12-12 (opción recomendada): NC-011.5 — **No se redistribuye Oracle Instant Client.** Se priorizan drivers sin cliente nativo (modo Thin de `node-oracledb` para 12.1+, `go-ora` para el resto si pasa los gates *(reemplazado por NC-014.3: Oracle anterior a 12.1 va en Java con `ojdbc8`, sin `go-ora`)*). Si un caso exige OCI, el usuario instala Instant Client por su cuenta y la app lo detecta y lo usa.]
- [RESUELTO 2026-12-12: NC-011.6 — **El código lo mantienen agentes de IA**, sin un responsable humano por lenguaje. Como ninguna persona conserva el conocimiento, este queda en el repositorio: (1) una guía para agentes por lenguaje (`src/backend/shell/CLAUDE.md`, `src/backend/drivers/go/CLAUDE.md`, `src/backend/drivers/jvm/CLAUDE.md`) con comandos, convenciones y checks; (2) toolchains fijados (`rust-toolchain.toml`, directiva `toolchain` de `go.mod`); (3) gates de CI obligatorios para fusionar: `clippy -D warnings`, `cargo deny`, `golangci-lint`, `govulncheck`, `check:docs`, suite de conformidad y vectores dorados; (4) cada decisión de lenguaje en un ADR. **Lo que no se delega a un agente**: la custodia de las claves de firma y del updater, y la aprobación de cada release, que quedan en una persona (012 T015).]
- [RESUELTO 2026-12-19 (opción recomendada, reauditoría, hallazgos 1 y 37): NC-011.7 — **Lote, ledger y estado del `COMMIT` en el protocolo.** (1) `WriteBatch` lleva el bloque `batch{run_id, batch_id, idempotency_key, key_range, row_count, digest}` y un `ledger_write`. `CopyChunk` lleva el mismo bloque **sin** `row_count` ni `digest`, porque `engine` no los conoce de antemano: su `ledger_write` los trae como parámetros con nombre (`row_count`, `source_range_digest`) que el sidecar completa con lo que leyó, antes del `COMMIT`; el resto llega resuelto. Cada `CopyChunk` es un solo lote y una sola transacción. En esa ruta la `idempotency_key` se deriva sin el digest (Run, tabla, *chunk*, ordinal, `generation` y rango). La intención del lote se registra con esos dos valores nulos y se completa con `ChunkResult` o, tras un corte, con la fila del ledger. El bombeo directo exige ledger disponible (`supportsLedger`) y excluye `append` y `upsert` sobre una tabla preexistente y `delta_apply` (008 NC-008.11 necesita las claves en `engine`); si no, se usa la ruta normal. `WriteBatch` y `CopyChunk` llevan además `pre_write`, una sentencia parametrizada **opcional** que arma `engine` y que el sidecar ejecuta en la misma transacción **antes** de las filas; se usa para dos cosas: el borrado del rango en el primer lote de una re-migración con ledger (sin ledger, ese borrado va aparte y antes del primer lote, 007 NC-007.23) y el borrado previo de las filas en conflicto de un lote de `delta_apply` (solo 017 FR-011 (b); con o sin ledger; el borrado adelantado de (a) es un lote de `delta_apply` normal, con su fila en el ledger) (ajustado 2026-12-29, revisión independiente). `ledger_write` es una sentencia **parametrizada** que arma `engine` con el dialecto (tabla `_dbm_batch_ledger`, columnas y valores; identificadores por `quoteIdent`). El sidecar la ejecuta **mecánicamente dentro de la misma transacción** que las filas del lote: no decide nada, así que sigue sin lógica de negocio (FR-006). (2) Mensaje nuevo por lote **`CommitState{batch_id, state}`** con `state` ∈ `not_sent | sent_unacked | committed | rolled_back`: el sidecar lo emite al **enviar** el `COMMIT` y al **recibir** su respuesta, para que la parada de emergencia (NC-009.7) sepa si hay un `COMMIT` en vuelo. En `CopyChunk`, `CommitState{committed}` lleva además `row_count` y `digest`, para que `engine` persista `committed` con el digest. Mensaje nuevo para la reconciliación: **`LedgerProbe{idempotency_key, probe_statement, timeout_ms}`** → **`LedgerProbeResult{state}`** con `state` ∈ `exists | absent | unknown`. `engine` arma la sentencia parametrizada; el sidecar la ejecuta en una transacción que siempre se revierte y no decide nada; `unknown` es tope vencido o conflicto (007 NC-007.12) (ajustado 2026-12-29, revisión independiente, RI-6). (3) La suite de conformidad suma seis casos comunes a TS, Go y Java: «`LedgerProbe`» (presente, ausente y tope vencido, sin dejar filas), «ledger y lote en la misma transacción» (se corta entre las filas y el ledger y no queda ninguno de los dos), «`CommitState`», «`CopyChunk` completa el ledger», «`pre_write` en la misma transacción» y «lote vacío»: si la relectura de un *chunk* da cero filas, se envía igual un lote sin filas con `pre_write` y `ledger_write` (`row_count` = 0), y el sidecar ejecuta las dos y confirma (007 NC-007.23) (ajustado 2026-12-29, revisión independiente, RI-9). Tareas T033, T034 y T038 (Go), 007 T035 (drivers TS) y 014 T022 y T024 (Java); la remisión desde NC-007.12 y NC-007.16 es a esta NC. (4) **Medición de `GODEBUG`** (L-005): `tlsrsakex` y `x509negativeserial` se vuelven a medir con el toolchain de `docker/dev/tools.lock` (Go 1.27.5) antes de cerrar la Etapa 4 y el resultado va al ADR-0012 (T035). (ajustado 2026-12-29, segundo Analyze, ER-09)]
