# Plan de implementación: Drivers nativos Go/Rust

**Rama**: `011-drivers-nativos-go-rust` | **Fecha**: 2026-12-12 | **Spec**: [spec.md](spec.md)
**Depende de**: 001 (MigrationEngine, supervisor), 004 (DialectPlugin y suite de contrato), 005 (TLS legacy). Se ejecuta **después** de que 004 deje la suite de contrato estable.

## Resumen
Primero se **verifica** (spikes de TLS y de empaquetado), luego se define el protocolo y la suite de conformidad, luego se implementa el primer sidecar (Go, SQL Server legacy) y recién entonces se evalúan los demás motores con el marco. La documentación por función se activa **antes** de escribir el primer sidecar para que nazca documentado.

## Contexto técnico
**Lenguajes**: TypeScript estricto (host, plugins, conformidad); Go (versión mínima según el driver elegido; `go-mssqldb` actual exige Go ≥ 1.25: fijar en el spike); Rust (solo con excepción).
**Protocolo**: propuesta Protobuf sobre `stdio` con prefijo de longitud (NC-011.4).
**Pruebas**: conformidad caja negra, unitarias por lenguaje, doctests, integración Docker contra versiones legacy (VM para SQL Server 2008).
**Plataformas**: Windows 10 1809+/11/Server y Linux glibc ≥ 2.28, x64 y ARM64.
**Restricciones**: Art. III (fidelidad), IV (memoria O(1)), V (secretos), IX (clean code + documentación), X (alcance exacto).

## Verificación de la constitución (v1.1.0)
- Art. II: el corte control/data plane conserva la matriz §4.2 sujeto a NC-011.3. ✔ pendiente de clarificar.
- Art. V: secretos solo en `Connect`; limitación de borrado de memoria documentada. ✔
- Art. IX: documentación obligatoria por función. ✔ (esta feature la introduce).
- Art. X: no se migra un motor que no falla un gate. ✔
- Art. XII (nuevo): drivers políglotas con ADR, máximo dos lenguajes. ✔

## Riesgos
- **R-1**: el driver TS (`tedious`) depende de la pila TLS del Node que empaquetamos. Con la feature 012 ese Node es el oficial (OpenSSL) y lo lanzamos nosotros con las banderas que hagan falta, lo que reduce el riesgo. Hasta que T001 lo confirme, no se sabe si TS cubre SQL Server 2008 con TLS 1.0. **Si cubre, el sidecar de SQL Server no hace falta.**
- **R-2**: Oracle OCI exige redistribuir un cliente nativo (NC-011.5).
- **R-3**: `go-mssqldb` y `xo/oracle` evolucionan rápido (Go ≥ 1.25 / 1.27.1): fijar versiones y toolchain en `go.mod`.

## Seguimiento de complejidad
| Desviación | Por qué | Alternativa descartada |
|---|---|---|
| Procesos y protocolo extra | Los drivers TS no cubren algunas versiones/TLS legacy (a confirmar en T001–T003) | Quedarse solo en TS: bloquea motores legacy |
| Segundo lenguaje (Rust) | Solo con ADR de excepción | Rust por defecto: duplica toolchain sin ventaja demostrada |

## Estructura de la documentación
`research.md`, `decision-framework.md`, `architecture-review.md`, `documentation-standard.md`, `contracts/driver-protocol.md`, `quickstart.md`, `tasks.md`.

## Estructura del código fuente (propuesta; ver `architecture-review.md`)
`src/infrastructure/driver-ipc/`, `drivers/proto/`, `drivers/go/`, `drivers/rust/` (condicional), `tests/conformance/`, `docs/adr/drivers/`.
