# Filtros seguros, objetos programáticos y prevención de inyección SQL

> **Fuente**: *DBMigrator — Especificación de Ejecución para Claude Code v5.1.0*: §9.12 (líneas 1104–1119); §9.13 (líneas 1121–1135); §10.6 (líneas 1178–1184).
> **Texto sin modificar** (las referencias «Sección N» apuntan a la numeración del documento original; ver `README.md` → mapa de trazabilidad).

## 9.12 Filtros seguros

Los filtros se modelan mediante AST restringido; SQL libre está deshabilitado por defecto.

```ts
type FilterExpression =
  | { kind: 'and'; items: ReadonlyArray<FilterExpression> }
  | { kind: 'or'; items: ReadonlyArray<FilterExpression> }
  | { kind: 'not'; item: FilterExpression }
  | { kind: 'comparison'; column: string; operator: '=' | '<>' | '<' | '<=' | '>' | '>=' | 'like'; value: ScalarValue }
  | { kind: 'is_null'; column: string; negated: boolean }
  | { kind: 'in'; column: string; values: ReadonlyArray<ScalarValue> }
  | { kind: 'between'; column: string; min: ScalarValue; max: ScalarValue };
```

El modo avanzado de SQL libre exige parser del dialecto y rechaza múltiples sentencias, DDL, DML, comentarios, subconsultas, referencias externas y funciones prohibidas. Siempre se muestra en Revisión y requiere aceptación explícita.

## 9.13 Objetos programáticos

Triggers, vistas, funciones y procedimientos almacenados están dentro del alcance de descubrimiento, clasificación, selección, exportación de DDL, análisis de dependencias, auditoría y reporte. La migración automática se permite únicamente cuando el plugin declara traducción y despliegue seguros para la combinación real de origen, destino, versión, permisos y objeto.

```ts
export type SchemaObjectStatus =
  | 'migrated_automatically'
  | 'migrated_manual_required'
  | 'supported_not_migrated'
  | 'unsupported_destination'
  | 'requires_review'
  | 'excluded_by_user';
```

Cada plugin debe introspectar y exportar DDL de objetos programáticos disponibles. El despliegue se programa después de tablas, datos, constraints, índices y secuencias salvo que el análisis de dependencias determine otro orden seguro. Los triggers del destino permanecen activos por defecto; desactivarlos es una operación de riesgo que exige confirmación, trazabilidad y verificación de reactivación.

### 10.6 Prevención de inyección SQL
- Valores: siempre parámetros.
- Identificadores: solo desde el esquema introspectado + `quoteIdent`.
- Filtro WHERE por tabla (texto libre del usuario): es un riesgo; mitigaciones:
  - Se ejecuta **solo en el origen**, dentro de la transacción `READ ONLY`.
  - Validar con un parser (`node-sql-parser`) que sea una única expresión booleana, sin `;`, sin subconsultas a otras tablas (configurable), sin comentarios, sin palabras clave DDL/DML.
  - Mostrarlo resaltado en la pantalla de Revisión.
