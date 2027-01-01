// Aplica una migración de la App DB en su propia transacción (001 T042, §26.1 paso 4: «cada una en transacción»).
// `BEGIN IMMEDIATE` toma el bloqueo de escritura antes de leer la versión: si otra conexión ya aplicó la migración, se
// ve adentro de la transacción y se saltea en lugar de aplicarla dos veces.
import type { Database } from 'better-sqlite3';

import { err, ok, type Result } from '@shared/result';

import type { AppDbMigration } from './AppDbMigration';
import { withStorageCode, type AppDbOpenError } from './AppDbOpenError';
import { createSchemaVersion, readSchemaState, writeSchemaVersion } from './schemaVersion';

/**
 * Aplica `migration` si la base está en la versión anterior; si ya está en esa versión o más, no hace nada.
 *
 * @param db - Conexión de escritura sin transacción abierta.
 * @param migration - Migración a aplicar.
 * @returns `ok` si quedó aplicada (por esta conexión o por otra), o `migration_failed` con el código; en ese caso la
 * transacción se deshizo y la base quedó como estaba.
 */
export function applyMigration(db: Database, migration: AppDbMigration): Result<void, AppDbOpenError> {
  const failed = (error?: unknown): Result<never, AppDbOpenError> =>
    err({ code: 'migration_failed', version: migration.version, ...withStorageCode(error) });
  try {
    db.exec('BEGIN IMMEDIATE');
  } catch (error) {
    return failed(error);
  }
  const outcome = migrateInTransaction(db, migration);
  if (!outcome.ok) {
    rollback(db);
    return outcome;
  }
  // Si la migración cerró la transacción por su cuenta, sus cambios ya no se pueden deshacer: se informa como falla.
  if (!db.inTransaction) return failed();
  try {
    db.exec('COMMIT');
    return ok(undefined);
  } catch (error) {
    rollback(db);
    return failed(error);
  }
}

/**
 * Cuerpo de la transacción: relee la versión, crea `schema_version` si la base está vacía, corre `up` y sube la versión.
 *
 * @param db - Conexión con la transacción abierta.
 * @param migration - Migración a aplicar.
 * @returns `ok` o el error; no cierra la transacción.
 */
function migrateInTransaction(db: Database, migration: AppDbMigration): Result<void, AppDbOpenError> {
  const state = readSchemaState(db);
  if (!state.ok) return state;
  try {
    if (state.value.kind === 'empty') createSchemaVersion(db);
    const current = state.value.kind === 'empty' ? 0 : state.value.version;
    if (current >= migration.version) return ok(undefined);
    migration.up(db);
    if (db.inTransaction) writeSchemaVersion(db, migration.version);
    return ok(undefined);
  } catch (error) {
    return err({ code: 'migration_failed', version: migration.version, ...withStorageCode(error) });
  }
}

/**
 * Deshace la transacción abierta, si queda alguna (SQLite puede haberla cerrado solo ante ciertos errores).
 *
 * @param db - Conexión.
 */
function rollback(db: Database): void {
  if (!db.inTransaction) return;
  try {
    db.exec('ROLLBACK');
  } catch {
    // Si ROLLBACK falla, SQLite deshace la transacción al cerrar la conexión, que es lo próximo que hace openAppDb.
  }
}
