# MigrationOptions (único esquema de opciones)

> **Fuente**: *DBMigrator — Especificación de Ejecución para Claude Code v5.1.0*: §11.6 (líneas 1259–1342).
> **Texto sin modificar** (las referencias «Sección N» apuntan a la numeración del documento original; ver `README.md` → mapa de trazabilidad).

### 11.6 `MigrationOptions` (ÚNICO esquema de opciones, con valores por defecto)

> Este es el único esquema de opciones de un Run. No crear variantes (`MigrationOptionsV2`, etc.). La Configuración global (11.11) guarda un objeto del mismo tipo como valores por defecto.

```ts
export const MigrationOptions = z.object({
  performance: z.object({
    batchTargetBytes: z.number().int().min(256 * 1024).max(256 * 1024 ** 2).default(8 * 1024 ** 2),
    batchMaxRows: z.number().int().min(100).max(100_000).default(10_000),
    isAdaptiveBatching: z.boolean().default(true),
    chunkTargetBytes: z.number().int().min(8 * 1024 ** 2).max(2 * 1024 ** 3).default(128 * 1024 ** 2),
    chunkMaxRows: z.number().int().min(10_000).max(50_000_000).default(1_000_000),
    parallelTables: z.number().int().min(1).max(16).default(2),
    parallelChunksPerTable: z.number().int().min(1).max(32).default(2),
    memoryBudgetMb: z.number().int().min(128).max(32_768).default(512),
    lobInlineThresholdBytes: z.number().int().min(1024).max(64 * 1024 ** 2).default(1024 ** 2),
    useBulkLoad: z.boolean().default(true),
    deferSecondaryIndexes: z.boolean().default(true),
    allowPassthroughCopy: z.boolean().default(true),
  }).prefault({}),
  errors: z.object({
    onRowError: z.enum(['abort', 'skip_and_log', 'isolate_and_log']).default('abort'),
    maxRowErrors: z.number().int().min(0).default(0),         // 0 = el primer error de fila aplica onRowError=abort
    retry: z.object({
      maxAttempts: z.number().int().min(0).max(20).default(5),
      baseDelayMs: z.number().int().min(50).default(500),
      maxDelayMs: z.number().int().min(100).default(30_000),
    }).prefault({}),
  }).prefault({}),
  consistency: z.object({
    mode: z.enum(['global_snapshot', 'flashback_scn', 'database_snapshot', 'per_chunk', 'frozen_source']).default('per_chunk'),
    transactionScope: z.enum(['per_batch', 'per_chunk']).default('per_batch'),
  }).prefault({}),
  target: z.object({
    defaultStrategy: TableStrategy.default('staging_swap'),
    captureBeforeImages: z.boolean().default(false),
    backupBeforeDestructive: z.boolean().default(true),
    disableTargetTriggers: z.boolean().default(false),
    resyncSequences: z.boolean().default(true),
    analyzeAfterLoad: z.boolean().default(true),
    identifierCase: z.enum(['preserve', 'lower', 'upper', 'target_convention']).default('target_convention'),
  }).prefault({}),
  integrity: z.object({
    levels: z.array(z.enum(['L0', 'L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L7']))
      .default(['L0', 'L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L7'])
      .refine((l) => l.includes('L1'), 'L1 no puede desactivarse'),
    sampleRowsPerTable: z.number().int().min(0).max(100_000).default(1_000),
    autoRemigrateMismatchedChunks: z.boolean().default(true),
    useServerSideHashWhenSameEngine: z.boolean().default(true),
  }).prefault({}),
  governor: z.object({
    isEnabled: z.boolean().default(true),
    maxConnectionsPerEndpoint: z.number().int().min(1).max(64).default(4),
    maxMbPerSecond: z.number().positive().optional(),
    maxRowsPerSecond: z.number().positive().optional(),
    probeIntervalSeconds: z.number().int().min(1).max(60).default(5),
    maxReplicaLagSeconds: z.number().int().min(0).default(30),
    maxActiveSessionsRatio: z.number().min(0.1).max(1).default(0.8),
    maxProbeLatencyMs: z.number().int().min(10).default(500),
    resumeAfterHealthySeconds: z.number().int().min(10).default(60),
  }).prefault({}),
  maintenanceWindows: z.array(z.object({
    daysOfWeek: z.array(z.number().int().min(0).max(6)).min(1),   // 0 = domingo
    start: z.string().regex(/^\d{2}:\d{2}$/), end: z.string().regex(/^\d{2}:\d{2}$/), // end < start = cruza medianoche
    timezone: z.string().min(1),                                   // IANA, p. ej. 'America/Argentina/Cordoba'
  })).default([]),                                                 // vacío = sin restricción horaria
  dataProtection: z.object({
    isSensitiveData: z.boolean().default(true),   // cifra rechazos/backups/PK en trazas; oculta valores en reportes
  }).prefault({}),
  trace: z.object({ detail: z.enum(['standard', 'detailed', 'forensic']).default('standard') }).prefault({}),
  engineSpecific: z.record(z.string(), z.record(z.string(), z.unknown())).default({}), // validado por el esquema de cada plugin (11.12.2)
  isDryRun: z.boolean().default(false),
});
export type MigrationOptions = z.infer<typeof MigrationOptions>;
```
Reglas cruzadas (en `superRefine` del plan, con mensaje en español):
- `flashback_scn` y `database_snapshot` solo si el origen los declara en capabilities; `global_snapshot` advierte si el origen es `production` y no es réplica.
- `staging_swap` requiere `atomicRename` en el destino; si no, se ofrece `create` con advertencia.
- `upsert` requiere PK en la tabla y capability `upsert !== 'none'`.
- `batchTargetBytes` < `chunkTargetBytes`; `maxDelayMs` ≥ `baseDelayMs`.
- `memoryBudgetMb` ≥ `parallelTables × parallelChunksPerTable × 2 × batchTargetBytes` (si no, se ajusta el paralelismo y se informa).
- Límite efectivo de conexiones y velocidad por endpoint = el **mínimo** entre `governor.*` y `loadLimits.*` del perfil de conexión.
- `maintenanceWindows[].timezone` debe ser una zona IANA válida (`Intl.supportedValuesOf('timeZone')`); `start ≠ end`.
- Si origen o destino son `production`: `consistency.mode = 'frozen_source'` exige confirmar en Revisión que el origen está congelado; `governor.isEnabled = false` exige confirmación en la "Zona de riesgo" (27.5).
