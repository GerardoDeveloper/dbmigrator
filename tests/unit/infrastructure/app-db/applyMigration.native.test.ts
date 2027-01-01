// Una migración por transacción (001 T042, §26.1 paso 4): se saltea si ya está aplicada, se deshace entera si falla
// (también por disco lleno), se rechaza si cierra la transacción por su cuenta y no se aplica dos veces cuando dos
// aperturas compiten por la misma base.
import { afterEach, describe, expect, it } from 'vitest';

import type { AppDbMigration } from '@infrastructure/app-db/AppDbMigration';
import { applyMigration } from '@infrastructure/app-db/applyMigration';
import { FOUNDATION_MIGRATIONS } from '@infrastructure/app-db/migrations/foundation';
import { openAppDb } from '@infrastructure/app-db/openAppDb';
import { readSchemaState } from '@infrastructure/app-db/schemaVersion';

import {
  foundationPlus,
  raw,
  rawVersion,
  removeTempDirs,
  tableMigration,
  tableNames,
  tempDbPath,
} from './app-db-fixtures.ts';

// Bytes de un BLOB que no entra en una base limitada a unas pocas páginas.
const LARGE_BLOB_BYTES = 1_000_000;

afterEach(removeTempDirs);

function migratedPath(): string {
  const path = tempDbPath();
  const db = openAppDb({ path, migrations: FOUNDATION_MIGRATIONS });
  if (!db.ok) throw new Error('setup failed');
  db.value.connection.close();
  return path;
}

describe('applyMigration', () => {
  it('applies the next migration and raises the version in the same transaction', () => {
    const path = migratedPath();
    const db = raw(path);

    expect(applyMigration(db, tableMigration(2))).toEqual({ ok: true, value: undefined });
    expect(readSchemaState(db)).toEqual({ ok: true, value: { kind: 'versioned', version: 2 } });
    expect(db.inTransaction).toBe(false);
    db.close();
  });

  it('skips a migration that is already applied without running it again', () => {
    const path = migratedPath();
    const db = raw(path);
    let runs = 0;
    const counted: AppDbMigration = {
      version: 1,
      name: 'again',
      up: () => {
        runs += 1;
      },
    };

    expect(applyMigration(db, counted).ok).toBe(true);
    expect(runs).toBe(0);
    db.close();
  });

  it('undoes everything when the disk fills up in the middle of a migration, and reports SQLITE_FULL', () => {
    const path = migratedPath();
    const db = raw(path);
    const fillsDisk: AppDbMigration = {
      version: 2,
      name: 'fills-disk',
      up: (connection) => {
        connection.exec('CREATE TABLE big (b BLOB)');
        // Limitar la base a las páginas que ya tiene simula un disco lleno real, sin llenar el disco de la máquina.
        const pages = connection.prepare('PRAGMA page_count').pluck().get();
        connection.prepare(`PRAGMA max_page_count = ${String(pages)}`).run();
        connection.prepare('INSERT INTO big VALUES (?)').run(Buffer.alloc(LARGE_BLOB_BYTES));
      },
    };

    expect(applyMigration(db, fillsDisk)).toEqual({
      ok: false,
      error: { code: 'migration_failed', version: 2, storageCode: 'SQLITE_FULL' },
    });
    expect(db.inTransaction).toBe(false);
    db.close();
    expect(rawVersion(path)).toBe(1);
    expect(tableNames(path)).not.toContain('big');
  });

  it('rejects a migration that commits on its own, because its changes could no longer be undone', () => {
    const path = migratedPath();
    const db = raw(path);
    const commits: AppDbMigration = {
      version: 2,
      name: 'commits',
      up: (connection) => {
        connection.exec('COMMIT');
      },
    };

    expect(applyMigration(db, commits)).toEqual({ ok: false, error: { code: 'migration_failed', version: 2 } });
    expect(db.inTransaction).toBe(false);
    db.close();
    expect(rawVersion(path)).toBe(1);
  });

  it('reports a failure to start the transaction, for example with one already open', () => {
    const path = migratedPath();
    const db = raw(path);
    db.exec('BEGIN');

    expect(applyMigration(db, tableMigration(2))).toMatchObject({ ok: false, error: { code: 'migration_failed' } });
    db.exec('ROLLBACK');
    db.close();
  });

  it('refuses to migrate a database that is not an App DB, from inside the transaction', () => {
    const path = tempDbPath();
    const db = raw(path);
    db.exec('CREATE TABLE other (x)');

    expect(applyMigration(db, tableMigration(1))).toEqual({ ok: false, error: { code: 'unrecognized_database' } });
    expect(db.inTransaction).toBe(false);
    db.close();
  });
});

describe('two openings of the same database at once', () => {
  it('lets the second one wait or fail cleanly while the first one migrates, and migrates only once', () => {
    const path = migratedPath();
    let competing: ReturnType<typeof openAppDb> | undefined;
    const migrations = foundationPlus((version) => ({
      version,
      name: 'competes',
      up: (connection) => {
        connection.exec('CREATE TABLE once (x)');
        // Mientras esta transacción tiene el bloqueo de escritura, otra apertura intenta migrar la misma base.
        competing = openAppDb({ path, migrations, busyTimeoutMs: 0 });
      },
    }));
    const first = openAppDb({ path, migrations });

    expect(first).toMatchObject({ ok: true, value: { version: 2 } });
    expect(competing).toMatchObject({
      ok: false,
      error: { code: 'migration_failed', version: 2, storageCode: 'SQLITE_BUSY' },
    });
    if (first.ok) first.value.connection.close();
    expect(rawVersion(path)).toBe(2);
    const again = openAppDb({ path, migrations });
    expect(again).toMatchObject({ ok: true, value: { version: 2, backup: null } });
    if (again.ok) again.value.connection.close();
  });

  it('opens a database that another connection keeps open', () => {
    const path = migratedPath();
    const first = openAppDb({ path, migrations: FOUNDATION_MIGRATIONS });
    const second = openAppDb({ path, migrations: FOUNDATION_MIGRATIONS });

    expect(first.ok && second.ok).toBe(true);
    if (first.ok) first.value.connection.close();
    if (second.ok) second.value.connection.close();
  });
});
