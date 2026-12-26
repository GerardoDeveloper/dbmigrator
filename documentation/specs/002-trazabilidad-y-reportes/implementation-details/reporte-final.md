# Reporte final de la migración

> **Fuente**: *DBMigrator — Especificación de Ejecución para Claude Code v5.1.0*: §24 (líneas 2324–2353).
> **Texto sin modificar** (las referencias «Sección N» apuntan a la numeración del documento original; ver `README.md` → mapa de trazabilidad).

## 24. REPORTE FINAL DE LA MIGRACIÓN

### 24.1 Generación
- Caso de uso `BuildReport` construye un `RunReport` (modelo tipado) **solo a partir del TraceStore**.
- Renderizadores (Strategy): pantalla interactiva en la app, **HTML autocontenido** (CSS y gráficos como SVG en línea, sin scripts ni recursos externos, imprimible), **PDF** (cargando ese HTML en una `BrowserWindow` oculta con la misma configuración segura y `webContents.printToPDF`, tamaño A4), **JSON** (para máquinas, con `reportSchemaVersion`) y **CSV** por tabla (UTF-8 con BOM para Excel, separador configurable).
- Cada reporte exportado lleva SHA-256 y etiqueta HMAC de autenticidad registrados en la tabla `report`; la app permite "Verificar reporte".

### 24.2 Contenido (en este orden)
1. **Resumen ejecutivo** con semáforo (verde/amarillo/rojo) y una frase en lenguaje claro, por ejemplo: "Se migraron 152 tablas y 1.240.553.210 filas (3,2 TB) de PostgreSQL a SQL Server en 6 h 12 min. Todas las verificaciones de integridad coincidieron. Hay 3 advertencias que conviene revisar."
2. **Datos del Run**: identificador, operador, equipo, versión de la app, fechas y horas de inicio y fin, duración, reanudaciones (cadena de Runs).
3. **Origen y destino**: motor, versión, servidor, base, entorno (producción/no), TLS (protocolo, cifrado, certificado), réplica sí/no.
4. **Configuración utilizada**: opciones que difieren de las predeterminadas, modo de consistencia, estrategia por tabla, confirmaciones aceptadas.
5. **Línea de tiempo**: fases con duración (diagrama de Gantt), pausas, throttling y reanudaciones.
6. **Resultado por tabla**: filas origen, filas destino, rechazadas, tamaño, duración, velocidad, estado de integridad (con ícono), ordenable y filtrable.
7. **Integridad de datos**: resultado de cada nivel L0–L7 por tabla, raíces de Merkle, chunks re-migrados, filas divergentes localizadas (si hubo) y la explicación de cada diferencia.
8. **Advertencias y conversiones con pérdida**: qué columnas, qué se pierde, aceptado por quién y cuándo.
9. **Errores y su resolución**: agrupados por categoría, cuántos se resolvieron con reintentos, cuáles requirieron acción.
10. **Filas rechazadas**: cantidad por tabla y motivo, ubicación del archivo cifrado.
11. **Impacto en el entorno productivo**: carga máxima observada, lag máximo de réplica, decisiones del Load Governor, tiempo en pausa por ventanas de mantenimiento.
12. **Rendimiento**: gráficos de filas/s y MB/s en el tiempo, memoria y CPU, cuello de botella detectado (lectura, transformación o escritura).
13. **Objetos no migrados**: procedimientos, triggers, funciones, vistas omitidas, con su DDL exportable.
14. **Recomendaciones y próximos pasos**: por ejemplo "Eliminar las tablas `_dbm_old_*` tras validar la aplicación", "Ejecutar backup completo del destino", "Revisar 12 filas rechazadas en `orders`".
15. **Anexo técnico**: DDL ejecutado, identificadores, hashes, firmas, glosario de términos.

### 24.3 Reglas de legibilidad
- Lenguaje claro en español; términos técnicos con tooltip/glosario.
- Números con formato local `es-AR` (`1.234.567,89`), bytes legibles (`3,2 TB`), duraciones legibles (`6 h 12 min`), fechas en la zona horaria del usuario y también en UTC en el anexo.
- Cada problema se presenta como **Qué pasó / Impacto / Qué hacer**.
- Accesible: contraste AA, no depender solo del color (íconos y texto en los estados), imprimible en A4.
- Nunca incluye datos de filas ni secretos (verificado por test), salvo que el usuario habilite explícitamente el muestreo de diferencias en un reporte cifrado.
