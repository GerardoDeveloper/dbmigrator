// Ajustes de conexión alrededor de una migración (001 T042, §14 `foreign_keys=ON`): claves foráneas apagadas
// mientras corre `up`, comprobadas antes del COMMIT, y encendidas de nuevo, igual que `max_page_count`, en todo camino.
import { afterEach, describe, expect, it } from 'vitest';

import type { AppDbMigration, MigrationConnection } from '@infrastructure/app-db/AppDbMigration';
import { applyMigration } from '@infrastructure/app-db/applyMigration';
import { restoreConnection, suspendForeignKeys } from '@infrastructure/app-db/migrationConnectionState';
import { FOUNDATION_MIGRATIONS } from '@infrastructure/app-db/migrations/foundation';
import { openAppDb } from '@infrastructure/app-db/openAppDb';

import { raw, rawVersion, removeTempDirs, tableNames, tempDbPath } from './app-db-fixtures.ts';

const FAILED_V2 = { ok: false, error: { code: 'migration_failed', version: 2 } };
const OK = { ok: true, value: undefined };
const SMALL_PAGE_LIMIT = 1000;

afterEach(removeTempDirs);

/** Base en versión 1 con una tabla padre y una hija, abierta en crudo con `foreign_keys=ON`. */
function withParentAndChild() {
  const path = tempDbPath();
  const opened = openAppDb({ path, migrations: FOUNDATION_MIGRATIONS });
  if (!opened.ok) throw new Error('setup failed');
  opened.value.connection.exec(
    'CREATE TABLE parent (id INTEGER PRIMARY KEY); CREATE TABLE child (p INTEGER REFERENCES parent (id));' +
      'INSERT INTO parent VALUES (1); INSERT INTO child VALUES (1);',
  );
  opened.value.connection.close();
  const db = raw(path);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  return { db, path };
}

/** Migración 2 con el `up` dado. */
function v2(up: (connection: MigrationConnection) => undefined): AppDbMigration {
  return { version: 2, name: 'probe', up };
}

describe('foreign keys around a migration', () => {
  it('fails the migration when foreign_key_check finds orphans, and turns foreign keys back on', () => {
    const { db, path } = withParentAndChild();
    const result = applyMigration(
      db,
      v2((connection) => {
        connection.exec('DELETE FROM parent');
        connection.exec('CREATE TABLE marker (x)');
        return undefined;
      }),
    );
    const foreignKeys: unknown = db.pragma('foreign_keys', { simple: true });
    db.close();

    expect(result).toEqual(FAILED_V2);
    expect(foreignKeys).toBe(1);
    expect(rawVersion(path)).toBe(1);
    expect(tableNames(path)).not.toContain('marker');
  });

  it.each([
    ['succeeds', (): undefined => undefined],
    [
      'throws',
      (): undefined => {
        throw new Error('boom');
      },
    ],
  ])('turns foreign keys back on when up %s', (outcome, up) => {
    const { db } = withParentAndChild();
    const result = applyMigration(db, v2(up));
    const foreignKeys: unknown = db.pragma('foreign_keys', { simple: true });
    db.close();

    expect(result.ok).toBe(outcome === 'succeeds');
    expect(foreignKeys).toBe(1);
  });

  it('keeps foreign keys off while up runs, so a referenced table can be dropped and rebuilt', () => {
    const { db } = withParentAndChild();
    let seen: unknown;
    const result = applyMigration(
      db,
      v2((connection) => {
        connection.exec('CREATE TABLE parent_new (id INTEGER PRIMARY KEY)');
        connection.exec('INSERT INTO parent_new SELECT id FROM parent');
        connection.exec('DROP TABLE parent');
        connection.exec('ALTER TABLE parent_new RENAME TO parent');
        seen = connection.prepare('PRAGMA foreign_key_check').get();
        return undefined;
      }),
    );
    db.close();

    expect(result).toEqual(OK);
    expect(seen).toBeUndefined();
  });
});

describe('max_page_count set by a migration', () => {
  it.each([
    ['fails', true],
    ['succeeds', false],
  ])('is restored when the migration %s', (_case, fails) => {
    const { db } = withParentAndChild();
    const before: unknown = db.pragma('max_page_count', { simple: true });
    const result = applyMigration(
      db,
      v2((connection) => {
        connection.exec(`PRAGMA max_page_count = ${String(SMALL_PAGE_LIMIT)}`);
        if (fails) throw new Error('boom');
        return undefined;
      }),
    );
    const after: unknown = db.pragma('max_page_count', { simple: true });
    db.close();

    expect(result.ok).toBe(!fails);
    expect(after).toBe(before);
  });
});

describe('suspendForeignKeys and restoreConnection', () => {
  it('saves max_page_count, turns foreign keys off, and restores both', () => {
    const { db } = withParentAndChild();
    const saved = suspendForeignKeys(db);
    const during: unknown = db.pragma('foreign_keys', { simple: true });
    db.pragma(`max_page_count = ${String(SMALL_PAGE_LIMIT)}`);
    const restored = saved.ok && restoreConnection(db, saved.value);
    const after: unknown = db.pragma('foreign_keys', { simple: true });
    db.close();

    expect(saved.ok && saved.value.maxPageCount).toBeGreaterThan(SMALL_PAGE_LIMIT);
    expect(during).toBe(0);
    expect(restored).toBe(true);
    expect(after).toBe(1);
  });

  it('reports a connection it cannot restore instead of handing it over as if it were', () => {
    const { db } = withParentAndChild();
    const pages: unknown = db.pragma('page_count', { simple: true });
    if (typeof pages !== 'number') throw new Error('page_count is not a number');
    // Un tope menor que las páginas que ya tiene la base: SQLite no lo acepta y deja otro valor.
    const restored = restoreConnection(db, { maxPageCount: pages - 1 });
    db.close();

    expect(restored).toBe(false);
  });
});
