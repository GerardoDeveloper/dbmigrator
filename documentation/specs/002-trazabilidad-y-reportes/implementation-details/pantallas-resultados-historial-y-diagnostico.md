# Pantallas de Resultados e Historial; paquete de diagnóstico

> **Fuente**: *DBMigrator — Especificación de Ejecución para Claude Code v5.1.0*: §11.9 (líneas 1438–1443); §11.10 (líneas 1445–1446); §15.7 (líneas 1725–1726).
> **Texto sin modificar** (las referencias «Sección N» apuntan a la numeración del documento original; ver `README.md` → mapa de trazabilidad).

### 11.9 Resultados
- Muestra el **reporte final completo** definido en la Sección 24 (resumen ejecutivo con semáforo, detalle por tabla, integridad L0–L7, errores y resolución, impacto en producción, rendimiento, recomendaciones).
- Estado final, duración, filas migradas, rechazadas, advertencias.
- Resultado de validación por tabla (todas las capas de la Sección 9.6).
- Acciones adicionales: Verificar firma del reporte, Rollback (Sección 15.6), Eliminar tablas `_dbm_old_*`, Exportar trazas del Run.
- Botones: Exportar reporte (HTML/PDF/JSON/CSV), Abrir carpeta de logs, Ver rechazos, Re-ejecutar validación, Re-ejecutar tablas fallidas.

### 11.10 Historial
- Lista de Runs con filtros (fecha, estado, origen, destino). Detalle de cada Run (plan, reporte, auditoría). Clonar plan como nueva migración.

### 15.7 Paquete de diagnóstico
Botón "Exportar diagnóstico": zip con logs redactados, trazas del Run (sin datos de filas), versión, entorno y configuración (sin secretos). Verificado por test que no contiene secretos.
