# Plan de implementación: Migraciones sobre bases productivas

**Rama**: `009-produccion-segura` | **Fecha**: 2026-12-12 | **Spec**: [spec.md](spec.md)
**Depende de**: 003, 006, 007, 008

## Resumen

Agregar las políticas y controles de producción de §22 (clasificación de entornos, perfil conservador, ventanas de mantenimiento, parada de emergencia, modos de consistencia, checklist y reporte de impacto) sobre el motor. El `MigrationEngine` ya expone `emergencyStop` (§9.1) y el protocolo ya define `EmergencyStop` y `UpdateGovernorLimits` (§12.2); esta feature **no** cambia esos contratos.

## Contexto técnico

**Pruebas**: caos (parada durante commit, fin de ventana), integración con réplica, test de contenido del reporte
**Restricciones**: origen siempre en solo lectura; único efecto de escritura permitido en el origen: *database snapshot* de SQL Server (§10.5)

## Verificación de la constitución

| Principio | Estado |
|---|---|
| VII. Operación segura sobre producción | ✅ NC-009.1 y NC-009.2 (resueltas) |
| VI. Trazabilidad | ✅ |

## Estructura de la documentación

```text
Documentacion/specs/009-produccion-segura/
├── spec.md · plan.md · quickstart.md · tasks.md
└── implementation-details/migraciones-sobre-bases-productivas.md   # §22 (texto sin modificar)
```

## Estructura del código fuente (según §5; lo no listado en §5 se marca «propuesto»)

```text
src/backend/application/policies/LoadGovernor.ts           # (§22.2, feature 007)
src/backend/application/preflight/                         # reglas de preflight, una por archivo (§5)
src/backend/application/use-cases/execution/               # StartRun, PauseRun, CancelRun… (§5)
src/backend/application/policies/MaintenanceWindowPolicy.ts   # (propuesto)
src/backend/plugins/<motor>/probes/                        # LoadProbe por motor (§5)
src/frontend/features/execution/                   # botón de parada de emergencia (§5)
src/frontend/features/review/                      # checklist de producción (§5)
```
