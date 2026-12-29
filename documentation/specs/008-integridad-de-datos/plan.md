# Plan de implementación: Integridad de datos

**Rama**: `008-integridad-de-datos` | **Fecha**: 2026-12-12 | **Spec**: [spec.md](spec.md)
**Depende de**: 002, 004, 007

## Resumen

Implementar la codificación canónica, el digest por chunk (ordenado, multiset, cubos hash), el árbol de Merkle, los niveles de validación L0–L7 y su integración con el pipeline, las trazas y el reporte.

## Contexto técnico

**Lenguaje**: TypeScript estricto; hashing en `worker_threads` (`engine-host/worker-pool/`)
**Pruebas**: vectores conocidos, property-based (determinismo), integración por pares de motores, mutation testing (umbrales de §16.8: `domain` ≥ 85%, `infrastructure` ≥ 70%)
**Restricciones**: memoria O(1); sin datos de filas en trazas

## Verificación de la constitución

| Principio | Estado |
|---|---|
| Constitución 1.12.2 (Arts. I a XX) | ✅ Se verifica contra la versión 1.12.2 (Analyze de Spec-kit 2026-12-28, AN-41; segundo Analyze 2026-12-29) |
| XIII. Eficiencia algorítmica | ✅ Dependen de N: codificación y digest ordenado o *multiset*, O(filas) con memoria O(1); cubos, O(filas) con a lo sumo 65.536 digests más un cubo (NC-008.9) y relectura solo del cubo que difiere; Merkle, O(chunks o cubos) y localización por búsqueda binaria; tablas preexistentes con `append` o `upsert`, validación por lote con trozos de claves, memoria O(lote) (NC-008.11) |
| XX. Equipo (015 FR-044) | ✅ `expert-migration` (integridad en TS); `expert-drivers-go` y `expert-drivers-java` (codificación y vectores dorados en sus sidecars); `expert-plugins-ts` (`ServerSideHasher`) |
| II. Capas y módulos genéricos (`lib`) | ✅ El hashing por streaming y el HMAC genérico (sin conocer motores ni planes) pueden ir en `src/backend/lib/`; `infrastructure/canonical-encoding/` y `infrastructure/crypto/` son los Adapters que los componen. `domain/validation/` no importa `lib` |
| III. Integridad numérica/temporal | ✅ NC-008.2, NC-008.3 y NC-008.5 (resueltas; reglas en `documentation/CANONICAL_ENCODING.md`); NC-008.7 agrega redondeo, `timestamptz`, Oracle `''`, fechas cero, `inf`/`nan` y `CHAR` |
| V. Secretos | ✅ NC-008.6: dos claves distintas (instalación y Run), ambas cifradas en el vault; ninguna fuera de `core` salvo la del Run hacia `engine` y el sidecar; una clave de datos por Run cifra las PK de la traza |
| IV. Memoria O(1) | ✅ |
| VIII. Pruebas primero | ✅ |
| XVIII. Patrones de diseño (1.8.1) | ✅ Strategy para el nivel de verificación (digest L1, comparación por muestreo, completa) y para las operaciones del plan de conversión, con los mismos vectores dorados en TS, Go y Java; Pipeline para el cálculo incremental del digest |
| XIX. SDD/ODD (1.8.1) | ✅ Se construye por SDD; cambiar la codificación canónica cambia un contrato y exige SDD con vectores nuevos, nunca un ajuste por ODD |

## Estructura de la documentación

```text
documentation/specs/008-integridad-de-datos/
├── spec.md · plan.md · quickstart.md · tasks.md
└── implementation-details/validacion-de-integridad.md    # §9.6 (texto sin modificar)
```

## Estructura del código fuente (según §5; lo no listado en §5 se marca «propuesto»)

```text
src/backend/domain/validation/                      # ValidationLevel, ValidationOutcome, MerkleTree (§5)
src/backend/domain/value-objects/                   # Digest (§5)
src/backend/infrastructure/canonical-encoding/      # codificación canónica (§5, §9.6)
src/backend/infrastructure/crypto/                  # hashing streaming, HMAC (§5)
src/backend/application/use-cases/validation/       # ValidateRun, VerifyChunk, LocateDivergentRows (§5)
src/backend/application/ports/dialect/              # ServerSideHasher es parte de los puertos del plugin (§7.1)
src/backend/plugins/<motor>/hashing/                # hashing del lado del servidor por motor (§5)
documentation/CANONICAL_ENCODING.md                  # (§5)
```
