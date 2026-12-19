# Modelo de datos: Motor de migración

> El modelo normativo está en `Documentacion/specs/001-fundacion-plataforma/data-model.md` (§6.1, §6.3–6.5, §14) y `Documentacion/specs/002-trazabilidad-y-reportes/data-model.md` (§23).

| Entidad | Resumen | Fuente |
|---|---|---|
| `Run` / `RunStatus` | Ejecución y su estado (lista única, ver NC-007.1) | §6.3 |
| `RunPhase` | Fase con peso para el progreso (NC-007.3) | §11.8, §23 |
| `TableRun` | Estado por tabla (`run_table`) | §23.3 |
| `Chunk` / `ChunkAttempt` | Rango *keyset*, intentos, estado | §9.3, §23.3 |
| `Batch` | Lote con `idempotencyKey` y digest (NC-002.3) | §9.10 |
| `GovernorDecision` | Cambios de paralelismo/lote | §9.7, §23.3 |
| `Checkpoint` | Último lote confirmado | §9.11 |
