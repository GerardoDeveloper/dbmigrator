# Migraciones sobre bases de datos productivas

> **Fuente**: *DBMigrator — Especificación de Ejecución para Claude Code v5.1.0*: §22 (líneas 2053–2106).
> **Texto sin modificar** (las referencias «Sección N» apuntan a la numeración del documento original; ver `README.md` → mapa de trazabilidad).

## 22. MIGRACIONES SOBRE BASES DE DATOS PRODUCTIVAS

> Supuesto de diseño: la herramienta **se va a ejecutar contra bases productivas**, generalmente en horarios de baja carga. Toda decisión por defecto debe minimizar el impacto sobre la operación y el riesgo para los datos.

### 22.1 Clasificación de entornos
- Cada perfil de conexión tiene `environment: 'development' | 'testing' | 'staging' | 'production'` con color (producción = rojo) visible en todas las pantallas.
- Si el origen o destino es `production`:
  - Se aplican los **perfiles de seguridad conservadores** (22.3) por defecto.
  - Revisión exige la checklist de producción (22.6) y confirmación tipada.
  - Las estrategias destructivas sobre un destino `production` requieren además que exista backup verificado o la estrategia staging-swap.

### 22.2 Load Governor (control de impacto en tiempo real)
Componente genérico en `application/policies/LoadGovernor.ts`, alimentado por los `LoadProbe` de cada plugin.
- Límites duros: máximo de conexiones por endpoint (por defecto 4 en producción), consultas concurrentes, velocidad máxima en filas/s y MB/s (token bucket).
- **Throttling adaptativo**: cada 5 s se muestrean métricas (latencia de una consulta testigo `SELECT 1`, sesiones activas, locks en espera, lag de réplica, y las métricas del motor). Si se supera un umbral → reducir velocidad un 50%; si persiste → pausa automática; se reanuda cuando las métricas vuelven por debajo del umbral durante 60 s (histéresis para evitar oscilaciones).
- Cada decisión se traza en `throttle_decision` con el motivo y las métricas que la provocaron.
- Umbrales configurables por perfil (valores por defecto conservadores).

### 22.3 Prácticas obligatorias en el origen productivo
- Sesión de **solo lectura** siempre; nunca DDL ni locks explícitos sobre el origen. (Única excepción opcional y confirmada: database snapshot de SQL Server, 29.5.)
- `lock_timeout` corto (2 s) para que la herramienta **nunca espere** detrás de la aplicación productiva ni la bloquee; `statement_timeout` por chunk.
- Prioridad baja donde exista (`DEADLOCK_PRIORITY LOW` en SQL Server).
- Lecturas por chunks indexados (verificado con `EXPLAIN` en preflight); prohibidos los full scans de tablas grandes en un solo statement.
- **Leer desde réplica** cuando esté disponible (recomendado y destacado en la UI), con control de lag.
- No modificar parámetros del servidor: solo parámetros de **sesión**.
- Pool pequeño, cierre ordenado de conexiones y verificación final de que no quedan sesiones abiertas de la herramienta.

### 22.4 Modos de consistencia (elección visible en Opciones y Revisión)
| Modo | Garantía | Impacto en producción | Recomendado para |
|---|---|---|---|
| `global_snapshot` | Punto en el tiempo exacto para todas las tablas | Transacción larga: bloat (PG), undo creciente (MySQL/Oracle) | Réplicas o ventanas sin escritura |
| `flashback_scn` (Oracle) | Punto en el tiempo exacto sin transacción larga | Depende de `UNDO_RETENTION` | Oracle productivo |
| `per_chunk` | Cada chunk es consistente; entre chunks puede haber cambios | Mínimo | Primarias con tráfico; se complementa con el reporte de drift (L7) |
| `database_snapshot` (SQL Server Enterprise/Developer) | Punto en el tiempo exacto sin transacción larga | Crea un snapshot de base (escritura en el servidor, espacio en disco); requiere confirmación (29.5) | SQL Server productivo, incluidas versiones 2008+ |
| `frozen_source` | La aplicación se detiene o se pone en solo lectura durante el corte | Requiere ventana de mantenimiento | Migraciones definitivas (cut-over) |

La pantalla de Revisión explica en lenguaje simple qué implica el modo elegido.

### 22.5 Prácticas en el destino productivo
- **Estrategia staging-swap recomendada**: se carga en `_dbm_stage_<tabla>`, se valida y recién entonces se hace el renombrado atómico (en una transacción donde el motor lo permita: PG, SQL Server; `RENAME TABLE` multi-tabla atómico en MySQL). La tabla anterior queda como `_dbm_old_<tabla>` para rollback inmediato.
- Triggers del destino: informar su existencia; desactivarlos solo con opción explícita.
- Informar el crecimiento esperado de logs de transacciones/WAL y sugerir backups de log.

### 22.6 Ventanas de mantenimiento y controles operativos
- Programar ventanas permitidas (días/horas con zona horaria IANA explícita; `end < start` significa que cruza la medianoche; los cambios de horario se resuelven con la zona IANA): fuera de ventana el Run se pausa con checkpoint y se reanuda automáticamente al abrirse la siguiente. La app debe estar abierta (o minimizada) para reanudar; si está cerrada, se reanuda al abrirla dentro de una ventana.
- **Botón de parada de emergencia** siempre visible (atajo dentro de la ventana siempre disponible; atajo global con `globalShortcut` solo donde el SO lo permite, por ejemplo no en algunas sesiones Wayland): detiene en menos de 10 s, revierte el lote en curso y deja todo trazado.
- **Checklist de producción** en Revisión (cada ítem queda registrado en `run_confirmation`):
  - Backup del destino verificado o estrategia staging-swap.
  - Ventana de mantenimiento acordada.
  - Equipos responsables notificados.
  - Réplica utilizada como origen (o motivo por el que no).
  - Espacio en disco suficiente en destino (verificado automáticamente).
  - Plan de rollback revisado.
- Simulación (dry-run) con `EXPLAIN` de las consultas y estimación de impacto antes de ejecutar sobre producción.
