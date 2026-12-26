# Realismo de volumen y tiempos

> **Fuente**: *DBMigrator — Especificación de Ejecución para Claude Code v5.1.0*: §9.4 (líneas 970–984).
> **Texto sin modificar** (las referencias «Sección N» apuntan a la numeración del documento original; ver `README.md` → mapa de trazabilidad).

### 9.4 Realismo de volumen y tiempos (mostrar en Revisión)
El cuello de botella suele ser la red y el disco del servidor, no la app. La pantalla de Revisión calcula la duración estimada con una prueba corta de velocidad ("Medir velocidad") y la muestra con esta referencia:

| Volumen | a 100 MB/s | a 500 MB/s | a 1 GB/s |
|---|---|---|---|
| 10 GB | ~1,7 min | ~20 s | ~10 s |
| 1 TB | ~2,8 h | ~34 min | ~17 min |
| 100 TB | ~11,6 días | ~2,3 días | ~1,2 días |
| 1 PB | ~116 días | ~23 días | ~11,6 días |

Consecuencias de diseño obligatorias para TB/PB:
- Las ejecuciones de varios días son un caso normal: checkpoint por chunk, reanudación tras reinicio del equipo, ventanas de mantenimiento con pausa/reanudación automática (Sección 22).
- Recomendar en la UI ejecutar la herramienta **cerca de los datos** (misma red/región que los servidores), no a través de VPN desde una notebook.
- Para PB se deja diseñado (v2): modo headless/CLI en servidores y **varios nodos de ejecución** que toman chunks con *leases* desde un TraceStore central compartido; plano de datos reemplazable por sidecar Go/Rust (Sección 2.2).
- Las trazas escalan: con chunks de 128 MB, 1 PB ≈ 8 millones de filas en `table_chunk`, manejable en SQLite; el detalle por lote es opcional (Sección 23.4).
