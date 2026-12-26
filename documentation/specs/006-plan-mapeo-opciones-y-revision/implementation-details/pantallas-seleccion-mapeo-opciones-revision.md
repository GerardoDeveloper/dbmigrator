# Pantallas: selección de objetos, mapeo, opciones y revisión

> **Fuente**: *DBMigrator — Especificación de Ejecución para Claude Code v5.1.0*: §11.3 (líneas 1242–1247); §11.4 (líneas 1249–1254); §11.5 (líneas 1256–1257); §11.7 (líneas 1344–1362).
> **Texto sin modificar** (las referencias «Sección N» apuntan a la numeración del documento original; ver `README.md` → mapa de trazabilidad).

### 11.3 Selección de objetos
- Árbol: esquemas → tablas / vistas (vistas se migran como tablas con datos o solo como DDL con advertencia).
- Columnas: nombre, filas estimadas, tamaño, PK sí/no, FK entrantes/salientes.
- Búsqueda, filtros, seleccionar todo, seleccionar por patrón (glob).
- Al seleccionar una tabla con FK hacia tablas no seleccionadas: advertir y ofrecer "Incluir dependencias".
- Filtro WHERE por tabla (editor con resaltado y validación, ver 10.6) + botón "Contar filas con filtro".

### 11.4 Mapeo
- Por tabla: nombre destino editable, esquema destino, estrategia (staging_swap [recomendada] / create / drop_and_create / truncate_and_load / append / upsert), solo las soportadas por las capabilities del destino.
- Grilla de columnas: origen (nombre, tipo nativo) → destino (nombre editable, tipo destino editable con sugerencia), nullable, transformación, excluir.
- Indicadores: verde (exacto), amarillo (`LOSSY`, con tooltip explicando la pérdida), rojo (`UNSUPPORTED`).
- Acciones masivas: aplicar normalización de nombres, aplicar transformación a columnas que coincidan con un patrón (ej.: `*email*` → mask).
- Vista previa del DDL destino por tabla (solo lectura, con copiar).

### 11.5 Opciones de migración (por Run)
Ver Sección 11.6 para el esquema completo. Agrupar en secciones colapsables que siguen los grupos del esquema: Rendimiento, Errores, Consistencia, Destino, Integridad, Control de carga y ventanas, Protección de datos, Trazabilidad. Perfiles predefinidos según 27.5.

### 11.7 Pantalla de Revisión y Confirmación (obligatoria)
Es la última barrera antes de escribir en el destino. Debe mostrar:
- **Resumen**: origen (motor, host, base, usuario, TLS) → destino (ídem). Nombre del plan.
- **Modo** y **cantidad de objetos**: tablas, columnas, filas estimadas, volumen estimado, duración estimada (basada en benchmark de conexión opcional "Medir velocidad").
- **Acciones destructivas resaltadas en rojo**: lista de tablas que se borrarán (`drop_and_create`) o vaciarán (`truncate_and_load`), con filas actuales en destino.
- **Advertencias**: conversiones `LOSSY`, tablas sin PK (no reanudables), TLS deshabilitado, origen con permisos de escritura, filtros WHERE activos, defaults omitidos, nombres truncados.
- **DDL completo** a ejecutar (colapsable, exportable a `.sql`).
- **Opciones elegidas** (diff contra los valores por defecto).
- Checkboxes obligatorios:
  - "Verifiqué que el destino es el correcto."
  - "Tengo un respaldo del destino o acepto el riesgo." (solo si hay acciones destructivas)
  - "Acepto las conversiones con pérdida listadas." (solo si hay `LOSSY`)
- **Confirmación reforzada** para acciones destructivas: el usuario debe escribir el nombre de la base destino exactamente.
- **Modo de consistencia** elegido con explicación en lenguaje simple de su impacto (Sección 22.4).
- **Impacto estimado en producción**: conexiones que se usarán, límites de velocidad, ventana de mantenimiento, uso de réplica, resultado del `EXPLAIN` de las consultas de chunk.
- **Checklist de producción** (Sección 22.6) cuando origen o destino sean `production`.
- **Plan de rollback** según la estrategia elegida (Sección 15.6) y niveles de validación de integridad que se ejecutarán (Sección 9.6).
- Botones: "Volver", "Exportar plan (JSON)", "Ejecutar simulación (dry-run)", **"Iniciar migración"** (deshabilitado hasta completar confirmaciones).
- Al confirmar: se guarda el plan con su hash SHA-256 y se registra en auditoría.
