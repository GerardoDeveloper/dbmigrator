# Revisión de arquitectura: mantenibilidad y comprensión

Revisión del spec v5.1.0 (§2.2, §4.2, §5, §7.1) y de lo que introduce esta feature. Severidad: **A** = resolver antes de implementar; **M** = resolver en la fase indicada; **B** = recomendación.

## Lo que ya está bien (no tocar)

- Matriz de dependencias de §4.2 (`domain` sin imports, plugins aislados) con `depcruise` en `verify`: es lo que hace posible cambiar un driver sin tocar el resto.
- Plugins registrados explícitamente (sin carga dinámica de código): menos superficie de ataque y trazabilidad clara.
- Un directorio por motor con estructura interna fija (`manifest`, `connection`, `reader`, `writer`, `ddl`, `types`, `errors`, `probes`, `hashing`): un desarrollador sabe dónde buscar.
- La interfaz `MigrationEngine` ya anticipa un sidecar (FR-006 de 001).

## Hallazgos

| # | Sev. | Hallazgo | Propuesta |
|---|---|---|---|
| H1 | A | `DialectPlugin` es una interfaz **TypeScript**; no existe contrato independiente del lenguaje, así que un driver Go o Java no tiene qué implementar. | Protocolo versionado (`contracts/driver-protocol.md`) + suite de conformidad caja negra. El contrato deja de ser «lo que hace el TS» y pasa a ser verificable por cualquiera. |
| H2 | A | Si el sidecar importara tipos o lógica del plugin TS se rompería la matriz §4.2 y habría dos fuentes de verdad. | Corte control/data plane: DDL, mapeo de tipos y estrategia siguen en TS; el sidecar solo hace E/S. Un puerto `DriverTransport` (en `application/ports`) lo implementa `infrastructure` y lo inyecta `engine-host`; los plugins no importan `infrastructure`. **Requiere enmendar §4.2 → NC-011.3.** |
| H3 | A | Los secretos pasarían a un segundo proceso con GC propio: el borrado de memoria no se puede garantizar. | Credenciales solo en `Connect`; vida mínima; declarar la limitación (Art. I: limitación, no garantía). Test: ningún secreto en `argv`, entorno, `stderr` ni crash dumps del sidecar. |
| H4 | M | Dos lenguajes de sidecar (Go y Java) multiplican toolchains, CI, firma y vulnerabilidades. | Un binario por lenguaje (no por motor); Rust solo en el shell y el PDF, nunca en drivers (NC-014.5); `govulncheck`, verificación de dependencias de Gradle, `cargo-deny` para el shell, lockfiles versionados, SBOM y firma en el pipeline (feature 001, Fase 7 de empaquetado y Fase 10 de cierre). |
| H5 | M | Cgo/cliente nativo (Oracle OCI) rompe la compilación cruzada y complica ARM64. | Gate G3 del marco de decisión; runner de CI nativo por plataforma si se acepta; el spec ya declara `test:native` (NC-001.5). |
| H6 | M | Sin versionado de protocolo, actualizar la app puede dejar un sidecar viejo incompatible. | `Hello` con `protocol_version` y verificador de rupturas del esquema en CI (`buf breaking` o equivalente: confirmar en T006). |
| H7 | M | Las reglas de Clean Code (≤ 40 líneas, ≤ 3 parámetros) están escritas para TS. | Equivalentes: Go (≤ 3 parámetros + `ctx`; más, con *options struct*), Java (≤ 3; más, con *record* de opciones) y Rust del shell (≤ 3; más, con *builder*/struct). Las mide el verificador de cada lenguaje. |
| H8 | M | La documentación por función no es verificable hoy. | `documentation-standard.md` + `check:docs` dentro de `verify` (T011–T012). |
| H9 | B | Dos rutas de lectura (TS y sidecar) pueden divergir en comportamiento. | La misma suite de conformidad corre sobre ambas; un motor tiene **una** implementación activa, no las dos. |
| H10 | B | El conocimiento de «por qué este lenguaje» se pierde con el tiempo. | ADR por motor con condición de revisión; el `README.md` del directorio del motor enlaza el ADR. |
| H11 | B | Un `if (motor === …)` fuera de plugins ya está prohibido; con sidecars la tentación es ramificar por lenguaje. | Prohibido ramificar por lenguaje fuera de `driver-ipc` y del registro; `check:forbidden` busca `'go'`/`'jvm'` fuera de esos puntos. |

## Estructura de directorios propuesta (a confirmar)

```
src/backend/plugins/<motor>/…                # sin cambios: manifest, ddl, types (TS)
src/backend/infrastructure/driver-ipc/       # cliente del protocolo + supervisión del proceso
src/backend/drivers/proto/                   # esquemas del protocolo (fuente única)
src/backend/drivers/go/  (go.mod)            # binario dbm-driver-go; un paquete por motor
src/backend/drivers/jvm/  (build.gradle.kts) # binario dbm-driver-jvm (feature 014)
tests/conformance/                           # suite caja negra en TS
Documentacion/adr/drivers/<motor>.md         # ADR de lenguaje por motor
```

## Qué mantiene esto entendible en 3 años

1. Un lenguaje de sidecar por defecto (Go), con la excepción registrada.
2. Un contrato verificable en lugar de tres implementaciones «parecidas».
3. Cada función documentada con su contrato y su porqué; cada elección de lenguaje con su ADR y su condición de revisión.
4. Sin lógica de negocio en los sidecars: reemplazar un driver es cambiar un adaptador delgado.
