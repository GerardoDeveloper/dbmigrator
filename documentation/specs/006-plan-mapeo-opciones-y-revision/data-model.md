# Modelo de datos: Plan, mapeo, opciones y revisión

> Resumen de entidades; las definiciones normativas están en `contracts/migration-options.md` (§11.6), `documentation/specs/001-fundacion-plataforma/contracts/contratos-zod-principales.md` (§6.2) y `documentation/specs/002-trazabilidad-y-reportes/data-model.md` (§23).

| Entidad | Resumen | Fuente |
|---|---|---|
| `MigrationPlan` | Selección + mapeo + opciones; inmutable al confirmar | §6.2 |
| `PlanVersion` | Versión con hash SHA-256 (tabla `plan_version`) | §23.3 |
| `MigrationOptions` | Estrategia, modo, rendimiento, validación; valores seguros por defecto | §11.6 |
| `FilterExpression` | Condición de fila validada (AST restringido) | §9.12 |
| `TableMapping` / `ColumnMapping` | Origen→destino con fidelidad | §6.2, §8 |
| `SchemaObjectStatus` | Estado de objetos programáticos | §9.13 |

Las dos tablas que faltaban en el texto fuente ya están definidas: `preset` en la App DB (NC-006.5; 006 T011) y `schema_object_status` en el TraceStore (NC-002.6; 002 T002).
