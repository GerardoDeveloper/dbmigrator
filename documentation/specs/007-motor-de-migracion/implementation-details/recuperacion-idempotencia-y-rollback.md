# Recuperación, idempotencia, commits inciertos y rollback

> **Fuente**: *DBMigrator — Especificación de Ejecución para Claude Code v5.1.0*: §9.10 (líneas 1068–1087); §9.11 (líneas 1089–1102); §15.6 (líneas 1716–1723).
> **Texto sin modificar** (las referencias «Sección N» apuntan a la numeración del documento original; ver `README.md` → mapa de trazabilidad).

## 9.10 Recuperación, idempotencia y commits inciertos

Cada batch tiene identidad determinista y trazable:

```ts
export interface BatchIdentity {
  readonly runId: RunId;
  readonly planVersionId: PlanVersionId;
  readonly tablePlanId: string;
  readonly chunkId: ChunkId;
  readonly batchOrdinal: number;
  readonly sourceRangeDigest: Digest;
  readonly rowCountExpected: number;
  readonly idempotencyKey: string;
}
```

El TraceStore registra inicio, digest de origen, filas leídas/enviadas/confirmadas, estado de commit, error clasificado, intentos y tiempos. Cuando el motor lo permita, la clave de idempotencia se persiste en tabla de control del destino dentro de la misma unidad transaccional. Nunca se confía solamente en `lastKey`.

Ante pérdida de conexión luego de enviar escritura o `commit` y antes de recibir confirmación, el batch pasa a `commit_uncertain`: no se reintenta automáticamente. La recuperación verifica `idempotencyKey`, digest, conteos y tabla de control; solo entonces confirma, revierte o reprocesa. Sin evidencia suficiente, el Run pasa a `manual_intervention_required`.

## 9.11 Rollback por estrategia

| Estrategia | Rollback automático | Condición |
|---|---|---|
| `create` | Sí | Solo eliminar objetos creados y trazados por el Run |
| `staging_swap` | Sí | Rename atómico comprobado y tabla anterior conservada |
| `drop_and_create` | No salvo backup | Restauración verificable disponible |
| `truncate_and_load` | No salvo backup | Restauración verificable disponible |
| `append` | Condicional | Filas identificables por Run/lote |
| `upsert` | No general | Snapshot previo de valores reemplazados |
| `schema_only` | Condicional | DDL realmente reversible en el motor |
| `data_only` | Depende | Se determina por la estrategia efectiva |

La UI nunca promete rollback automático sin evidencia suficiente para reconstruir el estado anterior.

### 15.6 Rollback (caso de uso `RollbackRun`, con su propia confirmación y trazas)
| Estrategia usada | Cómo se revierte |
|---|---|
| `create` | Eliminar solo los objetos creados por este Run (registrados en `ddl_statement`) |
| `staging_swap` | Revertir el renombrado: `_dbm_old_<tabla>` vuelve a ser la tabla original (la opción más segura en producción) |
| `drop_and_create` / `truncate_and_load` | Restaurar desde el backup previo tomado por la app; si no hubo backup, se informa que no es reversible (se advirtió en Revisión) |
| `append` | Borrar por los rangos de PK insertados por este Run (registrados por chunk) |
| `upsert` | Restaurar *before-images* capturadas (opción `captureBeforeImages`, cifradas) o informar no reversible |
