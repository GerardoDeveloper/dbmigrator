# Contrato IPC (renderer ⇄ main) y protocolo (main ⇄ engine)

> **Fuente**: *DBMigrator — Especificación de Ejecución para Claude Code v5.1.0*: §12 (líneas 1569–1620).
> **Texto sin modificar** (las referencias «Sección N» apuntan a la numeración del documento original; ver `README.md` → mapa de trazabilidad).

## 12. CONTRATO IPC (renderer ⇄ main) Y PROTOCOLO (main ⇄ engine)

### 12.1 Canales IPC
Definidos una sola vez en `src/shared/contracts/ipc.ts` como un mapa `{ canal: { request: ZodSchema, response: ZodSchema } }`. El preload, los controladores de main y el cliente del renderer se **derivan** de ese mapa (prohibido escribir nombres de canal como strings sueltos en otro lugar).

| Canal | Request | Response |
|---|---|---|
| `app:getInfo` | — | versión, SO, rutas de datos, backend de cifrado |
| `plugins:list` | — | manifests públicos (id, nombre, capabilities, `connectionForm`) |
| `profiles:list` | — | `ConnectionProfile[]` (sin secretos) |
| `profiles:save` | `ProfileInput` (+ `password?`, `sshPassphrase?`) | `ConnectionProfile` |
| `profiles:delete` | `{ id }` | `void` |
| `profiles:test` | `{ id } \| ProfileInput` | `ConnectionDiagnostics` (pasos con estado) |
| `profiles:export` / `profiles:import` | `{ ids, includeSecrets, password? }` / `{ filePath, password? }` | `{ path }` / `{ imported, skipped }` |
| `schema:introspect` | `{ profileId, namespaces? }` | `DbSchema` |
| `schema:countRows` | `{ profileId, table, where? }` | `{ count: string }` (bigint serializado) |
| `schema:explainChunkQuery` | `{ profileId, table }` | `{ usesIndex, plan }` |
| `mapping:suggest` | `{ sourceProfileId, targetProfileId, tables }` | `TablePlan[]` |
| `drafts:save` / `drafts:get` / `drafts:list` / `drafts:delete` | borrador del wizard | borrador |
| `plan:validate` | `MigrationPlan` | `ValidationResult` (errores y advertencias con ruta del campo) |
| `plan:preview` | `MigrationPlan` | `PlanPreview` |
| `plan:measureSpeed` | `{ planId }` | `{ readMbPerSecond, writeMbPerSecond \| null }` |
| `plan:export` / `plan:import` | plan / archivo | archivo / plan validado |
| `run:start` | `{ plan, confirmations, typedConfirmation? }` | `{ runId }` |
| `run:pause` / `run:resume` / `run:cancel` / `run:emergencyStop` | `{ runId }` | `void` |
| `settings:catalog`, `options:resolveEffective`, `presets:*`, `run:updateLiveSettings` | ver 11.12.7 | ver 11.12.7 |
| `run:listResumable` | — | Runs no terminales |
| `run:rollback` | `{ runId, typedConfirmation }` | `{ rollbackRunId }` |
| `run:list` / `run:get` | filtros paginados / `{ runId }` | `RunSummary[]` / `RunDetail` |
| `run:progress` (evento main→renderer) | — | `ProgressSnapshot` (11.8.1; máx. 4 por segundo) |
| `run:event` (evento main→renderer) | — | `RunUiEvent` (transiciones, advertencias, throttling) |
| `report:get` / `report:export` / `report:verify` | `{ runId }` / `{ runId, format }` / `{ filePath }` | `RunReport` / `{ path }` / `{ isValid, details }` |
| `trace:export` | `{ runId, format }` | `{ path }` |
| `diagnostics:export` | `{ runId? }` | `{ path }` |
| `settings:get` / `settings:save` / `settings:reset` | — / `AppSettings` / — | `AppSettings` |
| `vault:unlock` / `vault:lock` / `vault:setMasterPassword` | contraseña | estado del vault |
| `dialog:openFile` / `dialog:saveFile` / `shell:openPath` | filtros / nombre sugerido / ruta permitida | ruta o `null` |

Reglas:
- Todo handler usa `ipcMain.handle` envuelto en `safeHandler`: valida request y **response** con Zod, verifica `event.senderFrame.url`, captura errores y devuelve `{ ok: true, data } | { ok: false, error: { code, message, fieldPath? } }`. Nunca stack traces al renderer.
- `bigint` no es serializable por el *structured clone* del IPC de forma portable entre versiones de contratos: se envía siempre como `string` y se convierte en los bordes.
- `run:start` revalida en main el plan, las confirmaciones y la frase tipada, y recalcula el preview para comparar su hash con el que vio el usuario. Si difiere, rechaza con `PLAN_CHANGED`.
- `shell:openPath` solo abre rutas dentro de las carpetas de la app o elegidas por el usuario mediante diálogo.
- Los eventos de progreso se **agregan** en main (último valor por tabla) y se emiten como *snapshot* con throttle; nunca un evento IPC por lote.

### 12.2 Protocolo main ⇄ engine (`engine-host/protocol.ts`)
- Mensajes con `{ protocolVersion, messageId, type, payload }` validados con Zod en ambos extremos.
- Comandos main→engine: `StartRun`, `ResumeRun`, `Pause`, `Resume`, `Cancel`, `EmergencyStop`, `UpdateGovernorLimits`, `UpdateLiveSettings` (solo claves `editableDuringRun`, 11.12.6), `Shutdown`.
- Detección de pérdida del proceso padre: el motor escucha el cierre de `process.parentPort` y la falta de `Ack`; en ambos casos se detiene en el próximo límite de lote (rollback del lote en curso) y termina con código distinto de cero.
- Mensajes engine→main: `Heartbeat`, `TraceEvents` (lote), `CriticalTraceEvent` (requiere `Ack`), `Progress`, `RunFinished`, `FatalError`.
- **Escritor único del TraceStore**: solo main escribe en `trace.db`. El motor envía los eventos y, para los críticos (intenciones DDL, commit de lote/checkpoint, transiciones), **espera el `Ack` de persistencia** antes de continuar con el siguiente lote. Si el `Ack` no llega en 10 s, el motor pausa en el próximo límite de lote.
- Las credenciales viajan solo en `StartRun`/`ResumeRun` por `MessagePort`, nunca se registran ni se reenvían.
