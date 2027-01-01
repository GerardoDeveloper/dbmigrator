// Apertura de la App DB (001 T042, §14, §26.1 paso 4, §26.3, FR-017, FR-020). Orden: validar la lista de migraciones,
// preparar el archivo, inspeccionar con una conexión de solo lectura (una base más nueva, ajena o dañada no se toca:
// ni permisos, ni PRAGMA, ni checkpoint), abrir la de escritura con los PRAGMA de §14, copiar a `.bak-<versión>` y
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

/**
 * App DB abierta y al día. `backup` es la copia tomada antes de migrar, o `null` si no hubo copia: la base estaba
 * vacía, no había nada que migrar o otra apertura ya la había migrado.
 */
export interface OpenedAppDb {
  readonly connection: Database;
  readonly version: number;
  readonly backup: string | null;
}

/**
 * Abre la App DB, la migra hasta la última versión de `options.migrations` y la deja lista para los Repository.
 *
 * La lista la arma el composition root: en orden, sin huecos y con cada versión igual a su posición. Cada feature
 * agrega sus migraciones al final, con la versión siguiente; este módulo no conoce ninguna en particular.
 *
 * Ante un corte de luz o la muerte del proceso:
 * - Cada migración corre en su propia transacción. Si el corte llega antes de su `COMMIT`, SQLite la deshace al
 *   reabrir; las que ya hicieron `COMMIT` quedan aplicadas.
 * - La copia `.bak-<versión>` se publica con un `rename` solo cuando está completa y bajada a disco. El archivo queda
 *   con la copia anterior o con la nueva entera, nunca con una a medias.
 *
 * Qué copia y cuándo: solo si la base tiene datos y hay migraciones pendientes. Con migraciones pendientes,
 * `integrity_check` corre en la inspección de solo lectura, antes de escribir nada. La copia se toma antes de la
 * primera migración, con la versión que tiene la base en ese momento; si otra apertura ya la migró entera mientras
 * tanto, no hay copia y `backup` vale `null`. `VACUUM INTO` la toma como una instantánea consistente, incluido lo que
 * todavía está en el `-wal`. Si la base estaba vacía no hay copia y `backup` vale `null`.
 *
 * Si una migración falla, las anteriores quedan aplicadas y la base queda en la última versión confirmada. Ejemplo:
 * con las migraciones 1, 2 y 3, y una base en la versión 1, si la 3 falla, la 2 queda aplicada, la base queda en la
 * versión 2 y `.bak-1` guarda el estado previo a abrir. La copia no se borra al fallar.
 *
 * Complejidad: O(p·log p + m) tiempo y O(1) memoria; p = páginas de la base (copia e `integrity_check`), m = migraciones.
 *
 * @param options - Ruta, migraciones y señal.
 * @returns La conexión abierta y la copia tomada (la cierra quien llama), o un error de `AppDbOpenError`. Con error no
 * queda ninguna conexión abierta, ni su bloqueo de escritura.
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
 * Lee el estado con una conexión de solo lectura y rechaza lo que no se debe tocar. Si hay migraciones pendientes,
 * corre además `integrity_check` en esta misma conexión: una base dañada se rechaza antes de escribir nada (ni
 * permisos, ni `journal_mode`, ni la copia).
 *
 * Complejidad: O(p·log p) tiempo y O(1) memoria con migraciones pendientes, O(1) sin ellas; p = páginas de la base.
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
    if (!state.ok) return state;
    const current = versionIn(state.value);
    if (current > supported) return err({ code: 'newer_schema', found: current, supported });
    if (current === supported) return state;
    const checked = checkIntegrity(connection.value);
    return checked.ok ? state : checked;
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
 * Con la conexión de escritura: permisos, PRAGMA, copia y migraciones pendientes. La integridad ya la comprobó
 * `inspect`; las versiones solo suben, así que lo que otra apertura escriba entre medio lo hizo una migración.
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
  const current = versionIn(state.value);
  if (current > supported) return err({ code: 'newer_schema', found: current, supported });
  if (current === supported) return ok({ connection: db, version: current, backup: null });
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
 * `PRAGMA integrity_check` antes de escribir, copiar y migrar: una base dañada no se migra. Se usa en lugar de
 * `quick_check` porque este no compara el contenido de los índices con sus tablas. Solo corre cuando hay migraciones
 * pendientes.
 *
 * Complejidad: O(p·log p) tiempo y O(1) memoria; p = páginas de la base. Es el costo que se acepta por una base propia
 * y chica.
 *
 * @param db - Conexión de solo lectura de la inspección.
 * @returns `ok`, o `corrupt` (también si SQLite lanza un error de base dañada), `not_a_database` u `open_failed`.
 */
function checkIntegrity(db: Database): Result<void, AppDbOpenError> {
  try {
    return db.pragma('integrity_check(1)', { simple: true }) === 'ok' ? ok(undefined) : err({ code: 'corrupt' });
  } catch (error) {
    return err(readFailure(error));
  }
}

/**
 * Copia la base a `.bak-<versión>`, con la versión que tiene al copiarla. Si otra conexión migró mientras se copiaba,
 * la copia puede no ser de esa versión: se descarta y se intenta otra vez, hasta `MAX_SNAPSHOT_ATTEMPTS` veces. Solo
 * se publica una copia cuya versión no cambió entre la lectura anterior y la posterior. Cada intento vuelve a mirar si
 * queda algo pendiente: si otra apertura ya llevó la base a la última versión, no hay nada que proteger y no se copia.
 *
 * Complejidad: O(p) tiempo por intento y O(1) memoria; p = páginas de la base.
 *
 * @param db - Conexión de escritura sin transacción abierta.
 * @param options - Ruta, migraciones y señal.
 * @returns La ruta de la copia publicada; `null` si ya no queda ninguna migración pendiente; `aborted` si la señal ya
 * estaba disparada, `concurrent_change` si se agotaron los intentos con migraciones pendientes, o el error de lectura
 * o de copia (`backup_failed`).
 */
function backUp(db: Database, options: AppDbOptions): Result<string | null, AppDbOpenError> {
  for (let attempt = 0; attempt < MAX_SNAPSHOT_ATTEMPTS; attempt += 1) {
    if (options.signal?.aborted === true) return err({ code: 'aborted' });
    const copied = copyIfPending(db, options);
    if (copied !== undefined) return copied;
  }
  return err({ code: 'concurrent_change' });
}

/**
 * Un intento de `backUp`: si queda algo pendiente, copia y publica la copia solo si la versión no cambió mientras se
 * tomaba. Las versiones solo suben: si no cambió, nadie migró entre las dos lecturas y la copia es de esa versión; sin
 * pendientes ahora, no los habrá después.
 *
 * Complejidad: O(p) tiempo y O(1) memoria; p = páginas de la base.
 *
 * @param db - Conexión de escritura sin transacción abierta.
 * @param options - Ruta y migraciones.
 * @returns La ruta publicada, `null` si ya no queda nada pendiente, el error de lectura o de copia, o `undefined` si
 * otra apertura migró mientras se copiaba y todavía queda algo pendiente (la copia ya se descartó: hay que reintentar).
 */
function copyIfPending(db: Database, options: AppDbOptions): Result<string | null, AppDbOpenError> | undefined {
  const supported = options.migrations.length;
  const before = versionOf(db);
  // Otra apertura pudo migrar después de la lectura de `upgrade` o de un intento anterior.
  if (!before.ok || before.value >= supported) return before.ok ? ok(null) : before;
  const snapshot = takeSnapshot(db, backupPath(options.path, before.value));
  if (!snapshot.ok) return snapshot;
  const after = versionOf(db);
  if (after.ok && after.value === before.value) return publishSnapshot(snapshot.value);
  discard(snapshot.value);
  if (!after.ok) return after;
  return after.value >= supported ? ok(null) : undefined;
}

/**
 * Versión actual; una base vacía cuenta como 0.
 *
 * @param db - Conexión.
 * @returns La versión o el error de lectura.
 */
function versionOf(db: Database): Result<number, AppDbOpenError> {
  const state = readSchemaState(db);
  return state.ok ? ok(versionIn(state.value)) : state;
}

/**
 * Versión de un estado leído; una base vacía cuenta como 0.
 *
 * @param state - Estado de `schema_version`.
 * @returns La versión.
 */
function versionIn(state: SchemaState): number {
  return state.kind === 'empty' ? 0 : state.version;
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
