# Logging

> **Fuente**: *DBMigrator — Especificación de Ejecución para Claude Code v5.1.0*: §13 (líneas 1624–1634).
> **Texto sin modificar** (las referencias «Sección N» apuntan a la numeración del documento original; ver `README.md` → mapa de trazabilidad).

## 13. LOGGING

> Los logs son técnicos y complementarios. La **fuente de verdad** de lo ocurrido en una migración es el TraceStore (Sección 23).

- `pino` con salida JSON en `app.getPath('logs')`, rotación diaria y por tamaño (10 MB), retención configurable.
- Un archivo por proceso: `main-YYYY-MM-DD.log`, `engine-YYYY-MM-DD.log` (el proceso motor escribe su propio archivo con `pino.destination` asíncrono), `renderer-YYYY-MM-DD.log` (el renderer envía sus logs a main por un canal IPC con límite de tasa).
- Log por Run en `logs/runs/<runId>.log`.
- Campos estándar: `ts, level, process, runId, phase, table, chunkId, msg, durationMs, rows, correlationId`.
- Nunca `console.log` en código de producción (regla de lint).
- `redact` configurado (Sección 10.7).
- Correlación: cada request IPC lleva `requestId`.
