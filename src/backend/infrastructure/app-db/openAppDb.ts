// Apertura de la App DB (001 T042, §14, §26.1 paso 4, §26.3, FR-017, FR-020). Orden: validar la lista de migraciones,
// preparar el archivo, inspeccionar con una conexión de solo lectura (una base más nueva o ajena no se toca: ni
// permisos, ni PRAGMA, ni checkpoint), abrir la de escritura con los PRAGMA de §14, copiar a `.bak-<versión>` y
// aplicar lo pendiente, una migración por transacción. Patrón: Adapter, porque deja a better-sqlite3 detrás de una
// función que devuelve `Result` con códigos cerrados.
import Sqlite, { type Database } from 'better-sqlite3';

import { err, ok, type Result } from '@shared/result';

import { latestVersion, type AppDbMigration } from './AppDbMigration';
import { readFailure, type AppDbOpenError } from './AppDbOpenError';
import { backupPath, discard, publishSnapshot, takeSnapshot } from './appDbBackup';
import { prepareAppDbFile, restrictToOwner } from './appDbFile';
import { applyMigration } from './applyMigration';
import { readSchemaState, type SchemaState } from './schemaVersion';

/** Cuánto espera una conexión el bloqueo de otra antes de fallar con `SQLITE_BUSY` (valor por defecto). */
const DEFAULT_BUSY_TIMEOUT_MS = 5000;
// Si otra conexión migra mientras se copia, la copia se descarta y se vuelve a tomar, hasta este tope.
const MAX_SNAPSHOT_ATTEMPTS = 3;

/** Qué abrir y con qué migraciones. */
export interface AppDbOptions {
  /** Ruta de `dbmigrator.db` en la carpeta de datos del usuario. */
  readonly path: string;
  /** Migraciones de todas las features, en orden (1, 2, 3… sin huecos). */
  readonly migrations: readonly AppDbMigration[];
  /** Corta antes de la copia o entre migraciones; una migración en curso termina o se deshace entera. */
  readonly signal?: AbortSignal;
  readonly busyTimeoutMs?: number;
}

/** App DB abierta y al día. `backup` es la copia tomada antes de migrar, o `null` si no hubo que migrar. */
export interface OpenedAppDb {
  readonly connection: Database;
  readonly version: number;
  readonly backup: string | null;
}

/**
 * Abre la App DB, la migra hasta la última versión y la deja lista para los Repository.
 *
 * Complejidad: O(p·log p + m) en tiempo y O(1) en memoria respecto de los datos; p = páginas de la base (copia e
 * `integrity_check`, que cruza cada índice con su tabla), m = migraciones.
 *
 * @param options - Ruta, migraciones y señal.
 * @returns La conexión abierta (la cierra quien llama), o un error de {@link AppDbOpenError}; con error, no queda
 * ninguna conexión abierta.
 */
export function openAppDb(options: AppDbOptions): Result<OpenedAppDb, AppDbOpenError> {
  const supported = latestVersion(options.migrations);
  if (!supported.ok) return supported;
  const prepared = prepareAppDbFile(options.path);
  if (!prepared.ok) return prepared;
  const inspected = inspect(options, supported.value);
  if (!inspected.ok) return inspected;
  const connection = connect(options, false);
  if (!connection.ok) return connection;
  let result: Result<OpenedAppDb, AppDbOpenError> | undefined;
  try {
    result = upgrade(connection.value, options);
  } finally {
    // Con error, o si algo lanzó igual, no queda ninguna conexión (ni su bloqueo) abierta.
    if (result?.ok !== true) connection.value.close();
  }
  return result;
}

/**
 * Lee el estado con una conexión de solo lectura y rechaza lo que no se debe tocar.
 *
 * @param options - Opciones de apertura.
 * @param supported - Última versión que conoce la app.
 * @returns El estado, o `newer_schema`, `unrecognized_database`, `not_a_database`, `corrupt` u `open_failed`.
 */
function inspect(options: AppDbOptions, supported: number): Result<SchemaState, AppDbOpenError> {
  const connection = connect(options, true);
  if (!connection.ok) return connection;
  try {
    const state = readSchemaState(connection.value);
    if (state.ok && state.value.kind === 'versioned' && state.value.version > supported) {
      return err({ code: 'newer_schema', found: state.value.version, supported });
    }
    return state;
  } finally {
    connection.value.close();
  }
}

/**
 * Abre una conexión sobre el archivo, que ya existe.
 *
 * @param options - Ruta y espera por bloqueo.
 * @param readonly - `true` para la inspección, que no escribe.
 * @returns La conexión, o el error traducido.
 */
function connect(options: AppDbOptions, readonly: boolean): Result<Database, AppDbOpenError> {
  try {
    const timeout = options.busyTimeoutMs ?? DEFAULT_BUSY_TIMEOUT_MS;
    return ok(new Sqlite(options.path, { readonly, fileMustExist: true, timeout }));
  } catch (error) {
    return err(readFailure(error));
  }
}

/**
 * Con la conexión de escritura: permisos, PRAGMA, copia y migraciones pendientes.
 *
 * @param db - Conexión de escritura.
 * @param options - Opciones de apertura.
 * @returns La base abierta y su versión final, o el error.
 */
function upgrade(db: Database, options: AppDbOptions): Result<OpenedAppDb, AppDbOpenError> {
  const configured = configure(db, options.path);
  if (!configured.ok) return configured;
  const state = readSchemaState(db);
  if (!state.ok) return state;
  const supported = options.migrations.length;
  const current = state.value.kind === 'empty' ? 0 : state.value.version;
  if (current > supported) return err({ code: 'newer_schema', found: current, supported });
  if (current === supported) return ok({ connection: db, version: current, backup: null });
  const checked = checkIntegrity(db);
  if (!checked.ok) return checked;
  const backup = state.value.kind === 'empty' ? ok(null) : backUp(db, options);
  if (!backup.ok) return backup;
  const migrated = applyPending(db, options, current);
  return migrated.ok ? ok({ connection: db, version: supported, backup: backup.value }) : migrated;
}

/**
 * Deja el archivo solo para el dueño y fija los PRAGMA: `journal_mode=WAL` y `foreign_keys=ON` (§14) y
 * `synchronous=FULL` (con WAL, `NORMAL` puede perder el último commit ante un corte de luz).
 *
 * @param db - Conexión de escritura.
 * @param path - Ruta de la App DB.
 * @returns `ok`, u `open_failed` si el SO o SQLite no los aceptan (por ejemplo, WAL sobre un disco de red).
 */
function configure(db: Database, path: string): Result<void, AppDbOpenError> {
  try {
    restrictToOwner(path);
    const mode = db.pragma('journal_mode = WAL', { simple: true });
    db.pragma('foreign_keys = ON');
    db.pragma('synchronous = FULL');
    restrictToOwner(path);
    return mode === 'wal' ? ok(undefined) : err({ code: 'open_failed' });
  } catch (error) {
    return err(readFailure(error));
  }
}

/**
 * `PRAGMA integrity_check` antes de copiar y migrar: una base dañada no se migra. Se usa en lugar de `quick_check`
 * porque este no compara el contenido de los índices con sus tablas; cuesta O(p·log p) contra O(p), aceptable en una
 * base propia chica y solo cuando hay migraciones pendientes.
 *
 * @param db - Conexión de escritura.
 * @returns `ok`, o `corrupt`.
 */
function checkIntegrity(db: Database): Result<void, AppDbOpenError> {
  try {
    return db.pragma('integrity_check(1)', { simple: true }) === 'ok' ? ok(undefined) : err({ code: 'corrupt' });
  } catch (error) {
    return err(readFailure(error));
  }
}

/**
 * Copia la base a `.bak-<versión>`. Si otra conexión cambió la versión mientras se copiaba, la copia puede ser de
 * otra versión: se descarta y se toma otra.
 *
 * @param db - Conexión de escritura sin transacción.
 * @param options - Ruta y señal.
 * @returns La ruta de la copia, o `aborted`, `backup_failed`, `concurrent_change` o el error de lectura.
 */
function backUp(db: Database, options: AppDbOptions): Result<string, AppDbOpenError> {
  for (let attempt = 0; attempt < MAX_SNAPSHOT_ATTEMPTS; attempt += 1) {
    if (options.signal?.aborted === true) return err({ code: 'aborted' });
    const before = versionOf(db);
    if (!before.ok) return before;
    const snapshot = takeSnapshot(db, backupPath(options.path, before.value));
    if (!snapshot.ok) return snapshot;
    const after = versionOf(db);
    // Las versiones solo suben: si no cambió, nadie migró entre las dos lecturas y la copia es de `before`.
    if (after.ok && after.value === before.value) return publishSnapshot(snapshot.value);
    discard(snapshot.value);
    if (!after.ok) return after;
  }
  return err({ code: 'concurrent_change' });
}

/**
 * Versión actual; una base vacía cuenta como 0.
 *
 * @param db - Conexión.
 * @returns La versión o el error de lectura.
 */
function versionOf(db: Database): Result<number, AppDbOpenError> {
  const state = readSchemaState(db);
  if (!state.ok) return state;
  return ok(state.value.kind === 'empty' ? 0 : state.value.version);
}

/**
 * Aplica en orden las migraciones posteriores a `current`, cada una en su transacción; si otra conexión aplicó
 * alguna mientras tanto, se saltea adentro de la transacción.
 *
 * Complejidad: O(m) transacciones; m = migraciones pendientes.
 *
 * @param db - Conexión de escritura.
 * @param options - Migraciones y señal.
 * @param current - Versión leída antes de copiar; la lista empieza en 1, así que la pendiente es `migrations[current]`.
 * @returns `ok`, o `aborted` o `migration_failed` de la primera que falló (las anteriores quedan aplicadas).
 */
function applyPending(db: Database, options: AppDbOptions, current: number): Result<void, AppDbOpenError> {
  for (const migration of options.migrations.slice(current)) {
    if (options.signal?.aborted === true) return err({ code: 'aborted' });
    const applied = applyMigration(db, migration);
    if (!applied.ok) return applied;
  }
  return ok(undefined);
}
