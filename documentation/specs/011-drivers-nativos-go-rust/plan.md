# Plan de implementación: Drivers en sidecars Go y Java

**Rama**: `011-drivers-nativos-go-rust` (el nombre del directorio es histórico; Rust ya no es lenguaje de drivers) | **Fecha**: 2026-12-12 | **Spec**: [spec.md](spec.md)
**Depende de**: 001 (MigrationEngine, supervisor), 004 (DialectPlugin y suite de contrato), 005 (TLS legacy). Se ejecuta **después** de que 004 deje la suite de contrato estable.
**Etapa del ROADMAP**: la 3 (plugins y sidecar Go); sus spikes (T001, T003, T024) son de la Etapa 0 y la parte de SQL Server (T014–T017, T030) es de la Etapa 4.

## Resumen
Primero se **verifica** (spikes de TLS y de empaquetado), luego se define el protocolo y la suite de conformidad, luego se implementa el primer sidecar (Go, SQL Server) y recién entonces se evalúan los demás motores con el marco. La documentación por función se activa **antes** de escribir el primer sidecar para que nazca documentado.

## Contexto técnico
**Lenguajes**: TypeScript estricto (host, plugins, conformidad); Go 1.27.x (la versión exacta se fija en `src/backend/drivers/go/go.mod` y su directiva `toolchain` durante la Etapa 0, tarea T003); Java 25 para el sidecar de la feature 014. Rust solo en el shell y el PDF (Art. XII, NC-014.5), nunca en drivers.
**Protocolo**: Protobuf sobre `stdio` con prefijo de longitud (NC-011.4, resuelta; se confirma con el spike T006).
**Pruebas**: conformidad caja negra, unitarias por lenguaje, doctests, integración Docker contra versiones legacy (VM para SQL Server 2008).
**Plataformas**: Windows 10 1809+/11/Server y Linux con WebKitGTK 4.1 (Ubuntu 22.04/24.04, Debian 12/13, Fedora vigente; NC-012.1), x64 y ARM64.
**Restricciones**: Art. III (fidelidad), IV (memoria O(1)), V (secretos), IX (clean code + documentación), X (alcance exacto).

## Verificación de la constitución (v1.12.2)
Se verifica contra la versión 1.12.2, Arts. I a XX (ajustado 2026-12-29, segundo Analyze). El protocolo suma el lote, el ledger y `CommitState` (NC-011.7), sin lógica de negocio en el sidecar.
- Art. II (1.10.0, módulos genéricos y agnósticos, ADR-0023): lo que el sidecar Go puede escribir sin conocer el dominio (tramas del protocolo, colas con *backpressure*, cancelación con `context.Context`, redacción de secretos) va en `src/backend/drivers/go/internal/lib/<módulo>/`, sin importar otros paquetes internos del sidecar; lo controla `depguard` (015 T033). ✔
- Art. II: el corte control/data plane conserva la matriz §4.2 con la arista nueva `DriverTransport` (NC-011.3, resuelta). ✔
- Art. V: secretos solo en `Connect`; limitación de borrado de memoria documentada. ✔
- Art. IX: documentación obligatoria por función. ✔ (esta feature la introduce).
- Art. X: no se migra un motor que no falla un gate. ✔
- Art. XII: drivers políglotas con ADR; máximo dos lenguajes de sidecar (Go y Java); Rust no es lenguaje de drivers. ✔
- Art. XIII (eficiencia, 015 FR-045): dependen de N la lectura, la escritura, `CopyChunk` y el *digest* (O(n) tiempo, memoria O(1) respecto de las filas, acotada por lote y créditos) y la introspección del catálogo (O(n) u O(n log n) en tablas y columnas, sin N+1). El cliente `driver-ipc` no guarda filas entre lotes. ✔
- Art. XX (equipo, 015 FR-044): implementa `expert-drivers-go` el sidecar Go; `expert-core-ts`, `DriverTransport` y `driver-ipc`; `expert-platform-ops`, los gates de CI; `expert-shell-rust`, los lints de Rust. ✔
- Art. XVIII: Strategy por composición para las variantes de un driver (carga masiva, conversión de tipos, TLS por perfil), elegidas por *capabilities* y verificadas con la misma suite de conformidad en Go y Java; Adapter entre el protocolo del sidecar y el puerto `DriverTransport`. Sin Singleton global (`gochecknoglobals`). ✔
- Art. XIX: se construye por SDD; el protocolo del sidecar, los vectores dorados y el esquema del plan de conversión son contratos: cambiarlos corta a SDD. Un defecto local de un driver va por ODD. ✔

## Riesgos
- **R-1**: SQL Server va **entero** al sidecar Go (NC-011.1, resuelta): un solo driver, autenticación integrada y una sola pila TLS para 2008 y para versiones modernas. El spike T001 **solo valida** que `go-mssqldb` conecta con TLS 1.0 a SQL Server 2008 R2 en las 4 plataformas (con `tlsmin` y `GODEBUG` de RSA kex); no decide si el sidecar hace falta. Si T001 falla en alguna plataforma, se registra la limitación con evidencia (SC-002).
- **R-2** *(retirada: NC-014.3)*: «Oracle OCI exige redistribuir un cliente nativo». Ya no aplica: Oracle 12.1+ va en TS con `oracledb` Thin y Oracle anterior a 12.1 en Java con `ojdbc8`; no se redistribuye Instant Client.
- **R-3** *(retirada: NC-014.3 en lo que toca a Oracle)*: lo que queda es que `go-mssqldb` evoluciona rápido: fijar versiones y toolchain en `go.mod` (Go 1.27.x, ver arriba).

## Seguimiento de complejidad
| Desviación | Por qué | Alternativa descartada |
|---|---|---|
| Procesos y protocolo extra | SQL Server con TLS legacy y autenticación integrada necesita un solo driver para todas las versiones (NC-011.1) | Quedarse solo en TS: `tedious` no cubre SSPI ni la pila TLS legacy |
| Segundo lenguaje de sidecar (Java, feature 014) | Los drivers de referencia de Db2, Informix, SAP ASE, Teradata y Oracle viejo son JDBC tipo 4 | Go con cgo y clientes nativos: duplica toolchains y redistribución (NC-014.5) |

## Estructura de la documentación
`research.md`, `decision-framework.md`, `architecture-review.md`, `documentation-standard.md`, `contracts/driver-protocol.md`, `quickstart.md`, `tasks.md`.

## Estructura del código fuente (propuesta; ver `architecture-review.md`)
`src/backend/infrastructure/driver-ipc/`, `src/backend/drivers/proto/`, `src/backend/drivers/go/` (con `internal/lib/` para los módulos genéricos), `src/backend/drivers/jvm/` (feature 014; con `lib/`), `tests/conformance/`, `documentation/adr/drivers/`.
