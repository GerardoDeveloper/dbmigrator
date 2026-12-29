# Modelo de datos: Motor de migración

> El modelo normativo está en `documentation/specs/001-fundacion-plataforma/data-model.md` (§6.1, §6.3–6.5, §14) y `documentation/specs/002-trazabilidad-y-reportes/data-model.md` (§23).

| Entidad | Resumen | Fuente |
|---|---|---|
| `Run` / `RunStatus` | Ejecución y su estado (lista única, ver NC-007.1) | §6.3 |
| `RunPhase` | Fase con peso para el progreso (NC-007.3) | §11.8, §23 |
| `TableRun` | Estado por tabla (`run_table.status`: `pending`, `running`, `completed`, `completed_with_warnings`, `failed`, `skipped`, `manual_intervention_required`, `rolled_back`; NC-007.27), `target_rows_before` (conteo previo del destino), `target_rows_final` (conteo que deja el Run, NC-007.25) y `data_route` (`normal` \| `direct_copy`, NC-007.24) | §23.3 |
| `Chunk` / `ChunkAttempt` | Rango *keyset*, intentos, estado, `generation` (entero, 0 en la primera carga, +1 cada vez que se descartan y recargan sus filas) y `auto_remigrated` (0; tope de una re-migración automática) (NC-007.23) | §9.3, §23.3 |
| `Batch` | Lote con `idempotencyKey` (incluye la `generation` del chunk) y digest (NC-002.3, NC-007.23). En `CopyChunk`, la intención se registra con `row_count` y `source_range_digest` nulos y la clave se deriva sin el digest; `CommitState{committed}` trae los dos valores (NC-007.24). Guarda `range_start` y `range_end` (JSON; claves cifradas si `sensitiveData`) y `validation_status` (`pending` \| `verified` \| `mismatch` \| `unverifiable`, 008 NC-008.11; `NULL` = no aplica) | §9.10 |
| `RowReject` | Fila rechazada; guarda `batch_id`, `attempt` y la `generation` del chunk; se persiste antes del `COMMIT` y solo cuentan las del intento confirmado de la generación vigente (NC-007.29) | §23.3 |
| `GovernorDecision` | Cambios de paralelismo/lote | §9.7, §23.3 |
| `Checkpoint` | Último lote confirmado | §9.11 |
