# UX detallada de la pantalla de Ejecución

> **Fuente**: *DBMigrator — Especificación de Ejecución para Claude Code v5.1.0*: §27.5 «Ejecución» (líneas 2575–2590).
> **Texto sin modificar** (las referencias «Sección N» apuntan a la numeración del documento original; ver `README.md` → mapa de trazabilidad).

#### Ejecución
- La barra de progreso global de 0% a 100%, sus estados, cálculo y accesibilidad se definen en **11.8.1**.
```
 Migración ventas → dwh                    [⏸ Pausar] [✕ Cancelar] [⛔ PARADA DE EMERGENCIA]
 ████████████████████░░░░░░░░  63%   812 M / 1.240 M filas · 2,0 TB / 3,2 TB
 Velocidad 185 MB/s · Tiempo 3 h 54 min · Restante ~2 h 10 min      Fase: Carga de datos
 ⚠ Velocidad reducida: el lag de la réplica superó 30 s (desde 21:14)          [Detalle]
 ┌ Tabla ─────────────┬ Estado ─────┬ Progreso ───────┬ Velocidad ┬ Integridad ┐
 │ orders             │ Cargando    │ ████░░ 61%      │ 92 MB/s   │ L1 ✓       │
 │ customers          │ Verificada  │ ██████ 100%     │ —         │ ✓ L0–L7    │
```
- La parada de emergencia es roja, separada de los demás botones y pide una confirmación de un clic (no frase tipada) para que sea rápida.
- Tabla virtualizada, ordenable, con filtro por estado; clic en una tabla abre su detalle (chunks, reintentos, errores).
- Eventos importantes (throttling, pausa por ventana, reintentos agotados) aparecen como avisos en línea y en una línea de tiempo lateral, no como modales.
- Panel de logs colapsado por defecto.
- Si el usuario intenta cerrar la ventana: modal con tres opciones claras ("Pausar y cerrar", "Seguir y minimizar", "Cancelar migración"). En Linux, si no hay bandeja del sistema disponible, la opción "minimizar a la bandeja" se reemplaza por "minimizar".
