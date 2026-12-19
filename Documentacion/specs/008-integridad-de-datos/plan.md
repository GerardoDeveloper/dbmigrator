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
| III. Integridad numérica/temporal | ✅ NC-008.2 y NC-008.3 (resueltas) |
| IV. Memoria O(1) | ✅ |
| VIII. Pruebas primero | ✅ |

## Estructura de la documentación

```text
Documentacion/specs/008-integridad-de-datos/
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
Documentacion/CANONICAL_ENCODING.md                  # (§5)
```
