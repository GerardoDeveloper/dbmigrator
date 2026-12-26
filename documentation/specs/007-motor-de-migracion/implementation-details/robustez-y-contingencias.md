# Manejo de errores, robustez y planes de contingencia

> **Fuente**: *DBMigrator — Especificación de Ejecución para Claude Code v5.1.0*: §15 (encabezado) (líneas 1659–1659); §15.1 (líneas 1661–1665); §15.2 (líneas 1667–1671); §15.3 (líneas 1673–1682); §15.4 (líneas 1684–1689); §15.5 (líneas 1691–1714).
> **Texto sin modificar** (las referencias «Sección N» apuntan a la numeración del documento original; ver `README.md` → mapa de trazabilidad).

## 15. MANEJO DE ERRORES, ROBUSTEZ Y PLANES DE CONTINGENCIA

### 15.1 Principios
- **Fail-fast en preflight**: todo lo detectable antes de escribir se detecta antes.
- **Fail-soft en ejecución**: un error en un chunk aísla ese chunk (reintento o marca de fallo) sin tumbar el Run completo, salvo política `abort`.
- **Fail-safe siempre**: el destino nunca queda en un estado desconocido. Antes de cada acción con efectos se registra la **intención** en el TraceStore (`intent → done`), así tras cualquier caída se sabe exactamente qué se hizo y qué no.
- **Nunca un crash silencioso**: todo error termina en el TraceStore, en el log y, si afecta al usuario, en la UI con un mensaje claro.

### 15.2 Modelo de errores
- Errores **esperados** (conexión rechazada, permiso faltante, dato inválido) → `Result<T, E>` tipado. Errores **inesperados** (bugs) → excepciones capturadas en los límites.
- Jerarquía en `domain/errors` y `application/errors`: `AppError { code, category, userMessage, technicalMessage, retryable, cause }`.
- Categorías canónicas: `transient`, `connection`, `auth`, `permission`, `tls`, `schema`, `type_mapping`, `data`, `constraint`, `resource` (memoria, disco, conexiones), `cancelled`, `security`, `bug`.
- Cada plugin traduce códigos nativos (SQLSTATE, códigos MySQL/MSSQL, ORA-xxxxx) a esa categoría mediante su `ErrorClassifier` basado en tablas.

### 15.3 Límites de error (error boundaries) por capa
| Capa | Mecanismo |
|---|---|
| Renderer | `ErrorBoundary` global y por feature; ante crash del renderer (`render-process-gone`) main recarga la ventana y la UI se resincroniza con el estado del Run |
| IPC | `safeHandler`: valida, captura, responde `{ok:false, error}`, nunca propaga stack al renderer |
| Casos de uso | Devuelven `Result`; `try/catch` solo en el borde del caso de uso para convertir lo inesperado a `bug` |
| Pipeline de chunk | Cada chunk en su propio `try/catch` + `AbortController`; un fallo no afecta a otros chunks |
| Worker thread | Evento `error`/`exit` → el orquestador reencola el chunk |
| Proceso motor | `process.on('uncaughtException' / 'unhandledRejection')` → registrar, *flush* de trazas, salida controlada con código; el Supervisor decide |
| Proceso main | Handlers globales → registrar y mostrar diálogo de error recuperable. Si main muere, el proceso motor pierde los `Ack` del TraceStore (12.2), se detiene en el próximo límite de lote con rollback del lote en curso y termina; al reabrir la app se ofrece reanudar desde el último checkpoint confirmado |

### 15.4 Supervisor, watchdogs y degradación
- **Heartbeat**: el proceso motor envía latido cada 2 s con métricas. Sin latido por 30 s → se considera colgado: se toma registro, se termina el proceso y se reanuda desde el último checkpoint (máx. 3 reinicios automáticos en 30 min, luego requiere intervención).
- **Watchdog de memoria**: uso > 80% del presupuesto → reducir lote y paralelismo; > 90% → pausar lectores; > 95% → pausa completa con checkpoint. Configurar `--max-old-space-size` del proceso motor según el presupuesto.
- **Watchdog de disco**: espacio libre bajo en la carpeta de la app → bajar nivel de log, comprimir/rotar, y si sigue bajo, pausar con aviso.
- **Circuit breaker por endpoint**: N fallos consecutivos → abierto (pausa ese lado), prueba periódica en estado semiabierto, cierre al recuperarse.
- **Trazas a prueba de caídas**: el TraceStore usa WAL; los eventos críticos (transiciones de estado, intenciones, confirmaciones, eventos de seguridad) se escriben en forma síncrona; los eventos de alto volumen se escriben en lotes cada 250 ms. Si `trace.db` no está disponible, main (escritor único) escribe en un *journal* local append-only (`trace-journal-<runId>.ndjson`) que se reimporta al recuperarse; si tampoco hay disco, se pausa el Run (no se migran datos sin trazabilidad).

### 15.5 Matriz de contingencias (documentar como runbook en `docs/CONTINGENCY.md`)

| Escenario | Detección | Acción automática | Acción del usuario |
|---|---|---|---|
| Caída de red / conexión origen | Error `connection` | Reintentos con backoff; circuit breaker; Run en `paused` si persiste | Reanudar cuando vuelva la red |
| Caída de conexión destino a mitad de lote | Error en commit | Rollback del lote; verificar en reconexión si el commit llegó (conteo del rango) para no duplicar | — |
| Deadlock / timeout de lock | Código transitorio | Reintento del lote con jitter | — |
| Pico de carga en BD productiva | Load Governor (Sección 22) | Reducir velocidad o pausar con histéresis | Opcional: ajustar límites |
| Lag de réplica alto | LoadProbe | Throttling hasta bajar del umbral | — |
| Disco lleno en destino | Error `resource` | Pausar, registrar, notificar | Liberar espacio y reanudar |
| `max_connections` alcanzado | Error de conexión | Reducir pool y paralelismo, reintentar | — |
| Fila con dato inválido | Error `data` | Según política: abortar / saltar y registrar / aislar fila por fila | Revisar rechazos |
| Cambio de esquema en origen durante el run | Huella de esquema por fase | Pausar el Run y avisar | Decidir continuar, re-planificar o cancelar |
| Escrituras de terceros en el destino | L7 + conteos | Marcar tabla con advertencia/mismatch | Investigar |
| Divergencia de checksum | L2 | Re-migrar automáticamente los chunks afectados (1 vez); si persiste, `mismatch` | Revisar reporte |
| Crash del proceso motor (OOM, segfault de driver) | Evento `exit` / heartbeat | Reinicio y reanudación desde checkpoint (límite de reintentos) | Si se repite, bajar paralelismo |
| Crash del renderer | `render-process-gone` | Recargar la UI; el Run continúa | — |
| Cierre de la app / crash de main | Al reiniciar, Run en estado no terminal | Ofrecer reanudar; verificar coherencia del destino por chunk | Confirmar reanudación |
| Suspensión / apagado del SO | `powerMonitor` | Pausa con checkpoint; `powerSaveBlocker` activo durante el Run | Reanudar |
| Credenciales vencidas o rotadas | Error `auth` | Pausar | Ingresar nueva credencial y reanudar |
| Certificado TLS vencido o cambiado | Error `tls` | Pausar (nunca degradar TLS automáticamente) | Revisar y confirmar |
| Checkpoint corrupto | Hash del checkpoint inválido | Retroceder al checkpoint válido anterior del chunk | — |
| Snapshot demasiado viejo (`ORA-01555`, etc.) | Código específico | Reintentar el chunk con un SCN/snapshot nuevo y marcar en el reporte | — |
| Bug inesperado | Categoría `bug` | Registrar con contexto, pausar el Run (no abortar destructivamente) | Exportar paquete de diagnóstico |
