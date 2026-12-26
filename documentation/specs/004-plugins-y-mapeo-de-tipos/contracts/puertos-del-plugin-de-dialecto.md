# Plugins de dialecto: genérico vs. específico, puertos y capabilities

> **Fuente**: *DBMigrator — Especificación de Ejecución para Claude Code v5.1.0*: §7.0 (líneas 622–652); §7.1 (líneas 654–735).
> **Texto sin modificar** (las referencias «Sección N» apuntan a la numeración del documento original; ver `README.md` → mapa de trazabilidad).

### 7.0 Qué es genérico y qué es específico de cada motor

Regla de oro: **todo lo que pueda ser genérico, es genérico**. Lo específico vive **exclusivamente** en `src/plugins/<motor>`. Fuera de esa carpeta está prohibido escribir `if (engine === 'postgres')`, `switch (engine)` o importar un driver (regla ESLint `no-restricted-syntax` + `no-restricted-imports` + dependency-cruiser).

| Componente | Clasificación | Dónde vive | Cómo se logra |
|---|---|---|---|
| UI completa (wizard, revisión, ejecución, reporte, configuración) | **100% genérico** | `renderer` | Formularios de conexión generados desde el *descriptor* del manifest del plugin (campos, tipos, validaciones, puertos por defecto) |
| Orquestación del Run, máquina de estados, fases | **100% genérico** | `application`, `domain` | Usa puertos; consulta capabilities |
| Planificación y scheduling de chunks, paralelismo | **100% genérico** | `application/pipeline` | El plugin solo provee el `ChunkBoundaryProvider` |
| Pipeline de datos, backpressure, presupuesto de memoria | **100% genérico** | `application/pipeline` | Streams + semáforos por bytes |
| Retry, circuit breaker, load governor (lógica) | **100% genérico** | `application/policies` | El plugin solo clasifica errores y expone métricas |
| Checkpoints, trazabilidad, auditoría, reportes | **100% genérico** | `infrastructure/trace-store`, `application/use-cases/reporting` | |
| Codificación canónica y checksums de datos | **100% genérico** | `infrastructure/canonical-encoding` | Opera sobre valores canónicos ya decodificados |
| Grafo de dependencias FK, orden de carga | **100% genérico** | `domain/services` | Sobre el modelo canónico |
| Seguridad (secretos, TLS policy, cifrado de archivos, IPC) | **100% genérico** | `infrastructure`, `main` | El plugin traduce la policy TLS a opciones de su driver |
| Motor de mapeo de tipos | **Genérico guiado por datos** | `domain/types` + tablas en cada plugin | El algoritmo es genérico; cada plugin aporta su tabla `nativo ⇄ canónico` |
| Palabras reservadas, límites de identificadores y parámetros, puertos por defecto | **Genérico guiado por datos** | `manifest.ts` del plugin | Datos declarativos, no código |
| Clasificación de errores (transitorio/datos/fatal) | **Genérico guiado por datos** | `plugins/<m>/errors` | Tabla de códigos nativos → categoría canónica |
| Traducción de expresiones DEFAULT | **Genérico guiado por datos** | `plugins/<m>/ddl` | Diccionario de funciones conocidas |
| Conexión, pool, TLS, túnel con el driver | **Específico** | `plugins/<m>/connection` | |
| Introspección (consultas al catálogo) | **Específico** | `plugins/<m>/introspection` | Devuelve el modelo canónico `DbSchema` |
| Generación de DDL (sintaxis) | **Específico** | `plugins/<m>/ddl` | Implementa `DdlDialect` sobre un AST común |
| Lectura masiva eficiente | **Específico** | `plugins/<m>/reader` | COPY TO, streams, fetchArraySize, etc. |
| Escritura masiva eficiente | **Específico** | `plugins/<m>/writer` | COPY FROM, bulk API, executeMany, etc. |
| Upsert / MERGE | **Específico** | `plugins/<m>/writer` | |
| Snapshot/consistencia de lectura | **Específico** | `plugins/<m>/reader` | Declarado como capability |
| Identity/secuencias, deshabilitar constraints | **Específico** | `plugins/<m>/ddl` | |
| Límites de chunk (PK, ctid, ROWID, _id) | **Específico** | `plugins/<m>/reader` | `ChunkBoundaryProvider` |
| Métricas de carga del servidor y lag de réplicas | **Específico** | `plugins/<m>/probes` | `LoadProbe` |
| Hash del lado del servidor (opcional) | **Específico** | `plugins/<m>/hashing` | Solo para validación mismo-motor |
| Codec de tipos (driver ⇄ valor canónico) | **Específico** | `plugins/<m>/types` | |

### 7.1 Puertos de dialecto (segregados) y capabilities

```ts
// application/ports/dialect/DialectPlugin.ts
export interface DialectPlugin {
  readonly manifest: DialectManifest;
  createConnectionFactory(): ConnectionFactory;
  createIntrospector(conn: DbConnection): SchemaIntrospector;
  createReader(conn: DbConnection): RowReader;
  createChunkBoundaryProvider(conn: DbConnection): ChunkBoundaryProvider;
  createDdlDialect(): DdlDialect;
  createTypeCodec(): TypeCodec;
  createErrorClassifier(): ErrorClassifier;
  createBulkWriter?(conn: DbConnection): BulkWriter;          // opcional si el motor es solo origen
  createUpserter?(conn: DbConnection): Upserter;
  createConstraintManager?(conn: DbConnection): ConstraintManager;
  createSequenceManager?(conn: DbConnection): SequenceManager;
  createLoadProbe?(conn: DbConnection): LoadProbe;            // si falta → NoopLoadProbe
  createServerSideHasher?(conn: DbConnection): ServerSideHasher;
  createAggregateProfiler(conn: DbConnection): AggregateProfiler; // COUNT/MIN/MAX/SUM por columna
}

export interface DialectManifest {
  id: EngineId;                         // 'postgres' | 'mysql' | ...
  displayName: string;
  supportedVersions: { min: string; max?: string };
  defaultPort?: number;
  connectionForm: ConnectionFormDescriptor; // la UI se genera a partir de esto
  capabilities: DialectCapabilities;
  limits: { maxParamsPerStatement: number; maxIdentifierLength: number; maxRowBytes?: number };
  reservedWords: ReadonlySet<string>;
}

export interface DialectCapabilities {
  roles: ReadonlyArray<'source' | 'target'>;
  transactionalDdl: boolean;
  consistency: ReadonlyArray<'global_snapshot' | 'exported_snapshot' | 'flashback_scn' | 'database_snapshot' | 'per_chunk' | 'none'>;
  bulkLoad: 'copy_binary' | 'copy_text' | 'bulk_api' | 'array_bind' | 'multi_row_insert';
  upsert: 'on_conflict' | 'on_duplicate_key' | 'merge' | 'none';
  chunking: ReadonlyArray<'pk_range' | 'physical_range' | 'rowid_range' | 'object_id_range' | 'stream_only'>;
  disableConstraints: boolean;
  deferrableConstraints: boolean;
  identityInsert: boolean;
  atomicRename: boolean;                // permite estrategia staging-swap
  sessionLockTimeout: boolean;
  sessionStatementTimeout: boolean;
  lowPrioritySession: boolean;
  replicaLagProbe: boolean;
  serverSideHash: boolean;
  passthroughBinaryCopy: boolean;       // mismo motor sin decodificar (fast path)
}

// Ejemplos de puertos segregados
export interface RowReader {
  readChunk(req: ReadChunkRequest, signal: AbortSignal): AsyncIterable<RowBatch>;
}
export interface BulkWriter {
  writeBatch(req: WriteBatchRequest, uow: UnitOfWork): Promise<WriteBatchResult>; // devuelve filas confirmadas
}
export interface ChunkBoundaryProvider {
  nextBoundaries(t: TableRef, after: PkValue | null, targetRows: number, signal: AbortSignal): Promise<ChunkRange | null>;
}
export interface LoadProbe {
  sample(): Promise<ReadonlyArray<LoadMetric>>; // conexiones activas, locks en espera, lag, latencia
}
```

```ts
export interface ConnectionFactory { open(cfg: ResolvedConnectionConfig, role: 'source' | 'target', signal: AbortSignal): Promise<Result<DbConnection, ConnectionError>>; }
export interface DbConnection extends AsyncDisposable {           // usar con `await using`
  readonly role: 'source' | 'target';
  readonly serverInfo: { version: string; serverIdentity: string; timezone: string; encoding: string };
  beginUnitOfWork(): Promise<UnitOfWork>;                           // en origen lanza SourceWriteForbiddenError
  close(): Promise<void>;
}
export interface UnitOfWork { commit(): Promise<void>; rollback(): Promise<void>; readonly isActive: boolean; }
export interface RowBatch { readonly columns: ReadonlyArray<string>; readonly rows: ReadonlyArray<ReadonlyArray<CanonicalValue>>; readonly approxBytes: number; readonly lastKey: PkValue | null; }
```
- `ResolvedConnectionConfig` incluye los secretos ya descifrados; solo existe dentro del proceso motor y nunca se serializa a logs ni trazas.
- `RowBatch` es **columnar o array-de-arrays**, nunca array de objetos (Sección 9.5).
- Antes de usar un puerto opcional, el núcleo consulta `registry.supports(engine, 'upsert')`. La UI deshabilita opciones no soportadas leyendo las capabilities (por ejemplo, oculta "upsert" si el destino tiene `upsert: 'none'`).
- Cada plugin se registra explícitamente en `plugins/registry.ts` (sin carga dinámica de código desde disco por seguridad).
