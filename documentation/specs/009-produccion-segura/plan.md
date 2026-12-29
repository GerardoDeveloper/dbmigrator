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
| Constitución 1.12.2 (Arts. I a XX) | ✅ Se verifica contra la versión 1.12.2 (Analyze de Spec-kit 2026-12-28, AN-41; segundo Analyze 2026-12-29) |
| XIII. Eficiencia algorítmica | ✅ Dependen de N: reglas de preflight y marcadores de cambio, O(tablas), sin N+1 donde el catálogo permite una sola consulta; parada de emergencia, O(lotes en vuelo), acotados por los *workers*; muestras del reporte de impacto, en *streaming* |
| XX. Equipo (015 FR-044) | ✅ `expert-migration` (políticas, preflight, parada, `tla-ts`); `expert-plugins-ts` (sesiones y modos de consistencia); `expert-shell-rust` (atajo global); `expert-frontend-angular` (checklist y botón) |
| II. Capas y módulos genéricos (`lib`) | ✅ Las políticas (`MaintenanceWindowPolicy`, parada de emergencia) dependen del dominio y quedan en `application/policies/`. La evaluación genérica de ventanas horarias con zona IANA (sin conocer corridas ni motores) puede ir en `lib/` y la política la compone con el reloj inyectado |
| VII. Operación segura sobre producción | ✅ NC-009.1, NC-009.2 y NC-009.7 (resueltas; NC-009.7: `CommitState`, motores `none`, sin reanudación automática de estados inciertos) |
| VI. Trazabilidad | ✅ |
| XVIII. Patrones de diseño (1.8.1) | ✅ Strategy para el rollback por estrategia de migración y para la política de la parada de emergencia; la lista de verificación previa al corte puede ser una cadena de controles si crece. Si una sola variante alcanza, no se aplica ningún patrón |
| XIX. SDD/ODD (1.8.1) | ✅ Se construye por SDD; un cambio en el comportamiento de la parada de emergencia (NC-009.1) cambia el comportamiento esperado y va por SDD |

## Estructura de la documentación

```text
documentation/specs/009-produccion-segura/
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
