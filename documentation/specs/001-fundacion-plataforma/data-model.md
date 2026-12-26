# Modelo de dominio compartido y App DB

> **Fuente**: *DBMigrator — Especificación de Ejecución para Claude Code v5.1.0*: §6 (encabezado) (líneas 450–454); §6.1 (líneas 456–462); §6.3 (líneas 554–566); §6.4 (líneas 568–595); §6.5 (líneas 597–616); §14 (líneas 1638–1655).
> **Texto sin modificar** (las referencias «Sección N» apuntan a la numeración del documento original; ver `README.md` → mapa de trazabilidad).

## 6. MODELO DE DOMINIO (TIPOS)

> Ubicación: los **esquemas Zod** (validación en los bordes: IPC, protocolo main⇄engine, archivos importados) viven en `src/shared/contracts`. Los **tipos de dominio** (interfaces y value objects puros, sin Zod) viven en `src/domain`. Los tipos de contrato se derivan con `z.infer` y se mapean a tipos de dominio en los controladores; nunca se usa un tipo de Zod dentro de `domain`.
>
> Versión de Zod: **Zod 4** (fijada). Usar su API: `z.uuid()`, `z.iso.datetime()`, `z.email()`. En objetos anidados con valores por defecto internos usar `.prefault({})` (en Zod 4 `.default({})` devuelve el valor sin parsear y **no** aplica los defaults internos). Verificar contra los tipos instalados en `node_modules/zod` antes de usar cualquier otra API.

### 6.1 Identificadores
- Todos los IDs son **UUID v7** (ordenables por tiempo, mejor localidad en índices) generados por el puerto `IdGenerator` (adaptador con el paquete `uuid`). En tests se usa `SequentialIdGenerator`.
- Los IDs se tratan como value objects tipados (`RunId`, `ChunkId`, `ProfileId`...) con *branded types* para impedir mezclarlos:
  ```ts
  type Brand<T, B extends string> = T & { readonly __brand: B };
  export type RunId = Brand<string, 'RunId'>;
  ```

### 6.3 Estados del Run (fuente única)
```ts
export const RUN_STATUSES = [
  'draft', 'validated', 'confirmed', 'preflight', 'ready_to_run', 'running', 'throttled', 'paused',
  'cancelling', 'cancelled', 'validating', 'completed', 'completed_with_warnings',
  'failed', 'commit_uncertain', 'recovery_required', 'resuming', 'rollback_pending',
  'rolling_back', 'rolled_back', 'rollback_failed', 'manual_intervention_required',
] as const;
export type RunStatus = (typeof RUN_STATUSES)[number];
export const TERMINAL_STATUSES: ReadonlySet<RunStatus> =
  new Set(['cancelled', 'completed', 'completed_with_warnings', 'failed', 'rolled_back', 'rollback_failed', 'manual_intervention_required']);
```
Esta lista es la **única** definición: la máquina de estados (4.7), el catálogo `run_status` del TraceStore (23.3, sembrado desde esta constante) y la UI la importan. Prohibido redefinir estados en otro lugar.

### 6.4 Modelo canónico de esquema (dominio)
```ts
export interface DbSchema { engine: EngineId; serverVersion: string; namespaces: ReadonlyArray<SchemaNamespace>; fingerprint: string; }
export interface SchemaNamespace { name: string | null; tables: ReadonlyArray<TableDef>; views: ReadonlyArray<ViewDef>; sequences: ReadonlyArray<SequenceDef>; }
export interface TableDef {
  ref: TableRef;                                  // { schema: string | null; name: string }
  columns: ReadonlyArray<ColumnDef>;
  primaryKey: { name: string | null; columns: ReadonlyArray<string> } | null;
  foreignKeys: ReadonlyArray<ForeignKeyDef>;      // { name, columns, referenced: TableRef, referencedColumns, onDelete, onUpdate }
  indexes: ReadonlyArray<IndexDef>;               // { name, columns: {name, descending}[], isUnique, predicate: string | null }
  uniques: ReadonlyArray<UniqueDef>;              // { name, columns }
  checks: ReadonlyArray<CheckDef>;                // { name, expression (crudo, no se traduce automáticamente) }
  estimatedRows: bigint;                          // estadística del catálogo, puede estar desactualizada
  estimatedBytes: bigint | null;
  hasTriggers: boolean;
}
export interface ColumnDef {
  name: string; ordinal: number;
  nativeType: string; canonical: CanonicalType;
  isNullable: boolean;
  defaultExpression: string | null;               // crudo; se traduce o se omite con advertencia
  isIdentity: boolean; isGenerated: boolean;      // las columnas calculadas no se insertan
  length: number | null; precision: number | null; scale: number | null;
  isUnsigned: boolean; collation: string | null; comment: string | null;
}
export interface ViewDef { ref: TableRef; definition: string; }
export interface SequenceDef { ref: TableRef; current: string; increment: string; }
```

### 6.5 Representación de valores canónicos en memoria (crítico para la integridad)
| Tipo canónico | Representación TS | Nunca usar |
|---|---|---|
| boolean | `boolean` | `0/1` números |
| int16/int32 | `number` (validado en rango) | — |
| int64 / uint64 | `bigint` | `number` (pierde precisión sobre 2^53) |
| decimal(p,s) | `string` decimal normalizado (`-123.4500`) | `number`, `parseFloat` |
| float32/float64 | `number` | `toFixed` |
| texto | `string` (UTF-16 en memoria; UTF-8 exacto al codificar) | normalizar Unicode |
| binario/blob | `Uint8Array` / `Buffer` o `ReadableStream` si supera `lobInlineThresholdBytes` | `string` base64 en el hot path |
| date | `{ y, m, d }` (enteros) | `Date` (sufre zona horaria) |
| time | `{ h, mi, s, micros }` | `Date` |
| timestamp | `{ epochMicros: bigint }` sin zona | `Date` (solo tiene milisegundos) |
| timestamptz | `{ epochMicros: bigint, offsetMinutes: number }` | `Date` |
| uuid | `string` en minúsculas con guiones | — |
| json | `string` JSON original (canonicalizado con JCS solo para hashing) | objeto parseado en el hot path |
| interval | `{ months, days, micros: bigint }` | — |
| null | `null` | `undefined` |

`PkValue` = tupla ordenada de valores canónicos (`ReadonlyArray<CanonicalValue>`) que soporta PK compuestas; se serializa a JSON con bigint como string (`{"t":"i64","v":"9223372036854775807"}`).

## 14. BASE DE DATOS INTERNA (APP DB)

> La App DB guarda **solo** perfiles, secretos cifrados, configuración y borradores. Planes, Runs, checkpoints (`table_chunk.last_committed_key`) y auditoría van en el TraceStore (`trace.db`, Sección 23).

Archivo: `app.getPath('userData')/dbmigrator.db` (better-sqlite3, `journal_mode=WAL`, `foreign_keys=ON`).

```sql
-- 001_init.sql
CREATE TABLE schema_version (version INTEGER NOT NULL);
CREATE TABLE profiles (id TEXT PRIMARY KEY, data TEXT NOT NULL, created_at TEXT, updated_at TEXT);
CREATE TABLE secrets (ref TEXT PRIMARY KEY, backend TEXT NOT NULL CHECK (backend IN ('safe_storage','master_password')),
                      ciphertext BLOB NOT NULL, iv BLOB, auth_tag BLOB, kdf_params TEXT, created_at TEXT NOT NULL);
CREATE TABLE vault_meta (id INTEGER PRIMARY KEY CHECK (id = 1), kdf_salt BLOB, kdf_params TEXT, verifier BLOB);
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE drafts (id TEXT PRIMARY KEY, name TEXT, data TEXT NOT NULL, updated_at TEXT NOT NULL);
```
- Migraciones de esquema versionadas, aplicadas al inicio en una transacción.
- `profiles.data` y `drafts.data` guardan JSON validado con Zod al leer (si falla la validación, el registro se marca como dañado y se informa, nunca se descarta en silencio).
