// Aplica una migración de la App DB en su propia transacción (001 T042, §26.1 paso 4: «cada una en transacción»).
// `BEGIN IMMEDIATE` toma el bloqueo de escritura antes de leer la versión: si otra conexión ya aplicó la migración, se
// ve adentro de la transacción y se saltea en lugar de aplicarla dos veces. La migración no recibe la conexión sino una
// capacidad (MigrationSession) que no puede cerrar la transacción ni usarse después de que `up` vuelve; así todo lo que
// escribe queda dentro de la transacción y un ROLLBACK lo deshace entero.
import { types } from 'node:util';

import type { Database } from 'better-sqlite3';

import { err, ok, type Result } from '@shared/result';

import type { AppDbMigration, MigrationConnection } from './AppDbMigration';
import { withStorageCode, type AppDbOpenError } from './AppDbOpenError';
import { restoreConnection, suspendForeignKeys } from './migrationConnectionState';
import { MigrationSession } from './migrationSession';
import { createSchemaVersion, readSchemaState, writeSchemaVersion } from './schemaVersion';

/**
 * Aplica `migration` en su propia transacción, con `BEGIN IMMEDIATE`. La migración nunca controla la transacción: la
 * abre y la cierra este mecanismo, y la migración solo recibe la capacidad de `MigrationSession`, que no deja
 * `COMMIT`, `ROLLBACK` ni usar la conexión después de que `up` vuelve.
 *
 * Contrato: el `COMMIT` es el único punto en que la migración queda aplicada. Si `BEGIN IMMEDIATE` espera el bloqueo
 * y otra conexión ya la aplicó, la transacción la ve y se saltea en lugar de aplicarla dos veces. Las claves foráneas
 * se apagan antes de `BEGIN` (dentro de una transacción el PRAGMA no tiene efecto) y se comprueban con
 * `PRAGMA foreign_key_check` antes del `COMMIT`, como en el procedimiento de SQLite para reconstruir una tabla.
 *
 * Invariante: si las claves foráneas se pudieron apagar, al volver la conexión tiene `foreign_keys=ON`, comprobado al
 * releerlo. Si no se pudieron apagar, no corrió nada y quedaron como estaban. Si no se puede restaurar, el resultado es
 * `migration_failed` (quien llama cierra la conexión), aunque la migración haya quedado confirmada.
 *
 * Complejidad: la de `up` más O(f·log p + t) tiempo, por `PRAGMA foreign_key_check` y la lectura del esquema; f = filas
 * de las tablas hijas con claves foráneas, p = filas de sus tablas padre (con índice en la clave padre, cada búsqueda
 * cuesta O(log p)), t = objetos del esquema. Memoria O(1) más la de `up`.
 *
 * @param db - Conexión de escritura sin transacción abierta.
 * @param migration - Migración a aplicar.
 * @returns `ok` si quedó aplicada (por esta conexión o por otra), o `migration_failed` con el código del almacén si
 * algo falla. Si falló antes del `COMMIT`, la transacción se deshizo y la base quedó como estaba. Si la migración se
 * confirmó pero no se pudo restaurar `foreign_keys`, también es `migration_failed`, sin código: la migración sí quedó
 * aplicada. No lanza por lo que haga `up`.
 */
export function applyMigration(db: Database, migration: AppDbMigration): Result<void, AppDbOpenError> {
  const suspended = suspendForeignKeys(db);
  if (!suspended.ok) return migrationFailed(migration, suspended.error);
  const outcome = applyInTransaction(db, migration);
  const restored = restoreConnection(db);
  return outcome.ok && !restored ? migrationFailed(migration) : outcome;
}

/**
 * Abre la transacción, corre la migración y confirma solo si todo terminó bien; en cualquier otro camino, deshace.
 *
 * @param db - Conexión de escritura sin transacción abierta.
 * @param migration - Migración a aplicar.
 * @returns `ok` si se confirmó o ya estaba aplicada, o el error; la transacción nunca queda abierta.
 */
function applyInTransaction(db: Database, migration: AppDbMigration): Result<void, AppDbOpenError> {
  try {
    db.exec('BEGIN IMMEDIATE');
  } catch (error) {
    return migrationFailed(migration, error);
  }
  let outcome: Result<void, AppDbOpenError> | undefined;
  try {
    outcome = migrateInTransaction(db, migration);
    if (outcome.ok) {
      db.exec('COMMIT');
    }
  } catch (error) {
    outcome = migrationFailed(migration, error);
  } finally {
    // Cualquier camino que no sea un COMMIT exitoso deshace la transacción, también si algo lanzó.
    if (outcome?.ok !== true) rollback(db);
  }
  return outcome;
}

/**
 * Cuerpo de la transacción: relee la versión, crea `schema_version` si la base está vacía, corre `up`, comprueba
 * las claves foráneas y sube la versión.
 *
 * @param db - Conexión con la transacción abierta.
 * @param migration - Migración a aplicar.
 * @returns `ok`, o `migration_failed` si `up` falló, dejó filas huérfanas o rompió `schema_version`; no cierra la
 * transacción.
 * @throws {Error} El error de SQLite al crear o escribir `schema_version` (lo traduce quien llama).
 */
function migrateInTransaction(db: Database, migration: AppDbMigration): Result<void, AppDbOpenError> {
  const state = readSchemaState(db);
  if (!state.ok) return state;
  if (state.value.kind === 'empty') createSchemaVersion(db);
  const current = state.value.kind === 'empty' ? 0 : state.value.version;
  if (current >= migration.version) return ok(undefined);
  const ran = runUp(db, migration);
  if (!ran.ok) return ran;
  // Con las claves foráneas apagadas durante `up`, esta es la única comprobación de integridad referencial.
  if (db.prepare('PRAGMA foreign_key_check').get() !== undefined) return migrationFailed(migration);
  return writeSchemaVersion(db, migration.version) ? ok(undefined) : migrationFailed(migration);
}

/**
 * Corre `up` con una capacidad revocable y decide si terminó bien. La capacidad se revoca al volver `up`, pase lo que
 * pase, y así una promesa que siga corriendo no escribe después del `COMMIT`.
 *
 * @param db - Conexión con la transacción abierta.
 * @param migration - Migración a correr.
 * @returns `ok` solo si `up` volvió `undefined` sin lanzar, ninguna de sus sentencias falló y la transacción sigue
 * abierta; si no, `migration_failed` con el código de la primera sentencia que falló o de lo lanzado.
 */
function runUp(db: Database, migration: AppDbMigration): Result<void, AppDbOpenError> {
  const session = new MigrationSession(db);
  // El tipo dice `undefined`, pero en ejecución `up` puede devolver cualquier cosa (una promesa, por ejemplo).
  const untrusted: { up(connection: MigrationConnection): unknown } = migration;
  let returned: unknown;
  let thrown: { readonly error: unknown } | undefined;
  try {
    returned = untrusted.up(session.connection);
  } catch (error) {
    thrown = { error };
  } finally {
    session.close();
  }
  const failure = session.failure ?? thrown;
  if (failure !== undefined) return migrationFailed(migration, failure.error);
  if (returned !== undefined) {
    // Una promesa (migración `async`) seguiría escribiendo después del COMMIT: la capacidad ya está revocada.
    ignoreLateRejection(returned);
    return migrationFailed(migration);
  }
  return db.inTransaction ? ok(undefined) : migrationFailed(migration);
}

/**
 * Error de migración con el código del almacén, si lo tiene.
 *
 * @param migration - Migración que falló.
 * @param error - Lo capturado, si hubo algo.
 * @returns `migration_failed`.
 */
function migrationFailed(migration: AppDbMigration, error?: unknown): Result<never, AppDbOpenError> {
  return err({ code: 'migration_failed', version: migration.version, ...withStorageCode(error) });
}

/**
 * Si `value` es una promesa, le engancha un manejador vacío: la migración ya se informó como fallida y un rechazo
 * posterior sin manejar tumbaría el proceso (`unhandledRejection`). Nunca lanza, aunque `value` sea un Proxy.
 *
 * @param value - Lo que devolvió `up`.
 * @returns `undefined`.
 */
function ignoreLateRejection(value: unknown): void {
  // `isPromise` mira la ranura interna: no dispara trampas de un Proxy que haya devuelto la migración.
  if (types.isPromise(value)) value.then(undefined, () => undefined);
}

/**
 * Deshace la transacción abierta, si queda alguna. SQLite puede haberla cerrado sola ante errores como `SQLITE_FULL`;
 * en ese caso no hay nada que deshacer. Si el `ROLLBACK` falla, el cierre de la conexión la deshace igual.
 *
 * @param db - Conexión.
 * @returns `undefined`.
 */
function rollback(db: Database): void {
  if (!db.inTransaction) return;
  try {
    db.exec('ROLLBACK');
  } catch {
    // Si ROLLBACK falla, SQLite deshace la transacción al cerrar la conexión, que es lo próximo que hace openAppDb.
  }
}
