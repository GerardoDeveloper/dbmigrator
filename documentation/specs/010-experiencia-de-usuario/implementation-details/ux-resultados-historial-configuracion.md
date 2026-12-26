# UX detallada: Resultados, Historial y Configuración

> **Fuente**: *DBMigrator — Especificación de Ejecución para Claude Code v5.1.0*: §27.5 (encabezado) (líneas 2508–2508); §27.5 «Resultados» (líneas 2592–2595); §27.5 «Historial» (líneas 2597–2598); §27.5 «Configuración» (líneas 2600–2603).
> **Texto sin modificar** (las referencias «Sección N» apuntan a la numeración del documento original; ver `README.md` → mapa de trazabilidad).

### 27.5 Pantallas en detalle

#### Resultados
- Arriba, **semáforo grande** con la frase del resumen ejecutivo (24.2) y botones principales: "Exportar reporte" (primaria), "Ver detalle", y las acciones contextuales (Rollback si aplica, "Eliminar tablas _dbm_old_" con confirmación).
- Pestañas que siguen las secciones del reporte (Resumen, Tablas, Integridad, Advertencias, Errores, Rendimiento, Impacto, Anexo).
- Cada problema como tarjeta "Qué pasó / Impacto / Qué hacer" con botón de acción cuando existe ("Re-migrar 2 chunks").

#### Historial
- Tabla paginada con filtros (fecha, estado, origen, destino, entorno) y búsqueda; acciones por fila: ver reporte, clonar, exportar trazas.

#### Configuración
- Construida con el centro de configuración de **11.12**.
- Navegación por secciones a la izquierda; cambios con barra inferior "Tenés cambios sin guardar [Descartar] [Guardar]"; cada sección con "Restablecer esta sección".
- Opciones peligrosas (permitir TLS deshabilitado, desactivar el governor) agrupadas en "Zona de riesgo" con borde rojo y confirmación.
