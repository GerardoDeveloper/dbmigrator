// Capacidad que recibe una migración (001 T042, §26.1 paso 4): una sentencia por llamada, sin control de transacción,
// sin uso después de que `up` vuelve y sin seguir en autocommit cuando SQLite deshizo la transacción por su cuenta. Se
// prueba a través de applyMigration, que es quien la entrega, sobre una base real.
import { afterEach, describe, expect, it } from 'vitest';

import type { AppDbMigration, MigrationConnection, MigrationStatement } from '@infrastructure/app-db/AppDbMigration';
import { applyMigration } from '@infrastructure/app-db/applyMigration';
import { MigrationSession } from '@infrastructure/app-db/migrationSession';
import { FOUNDATION_MIGRATIONS } from '@infrastructure/app-db/migrations/foundation';
import { openAppDb } from '@infrastructure/app-db/openAppDb';

import { limitPages, raw, rawVersion, removeTempDirs, tableNames, tempDbPath } from './app-db-fixtures.ts';

const LARGE_BLOB_BYTES = 1_000_000;
const FAILED_V2 = { ok: false, error: { code: 'migration_failed', version: 2 } };

afterEach(removeTempDirs);

/** Base en versión 1, cerrada. */
function migratedPath(): string {
  const path = tempDbPath();
  const db = openAppDb({ path, migrations: FOUNDATION_MIGRATIONS });
  if (!db.ok) throw new Error('setup failed');
  db.value.connection.close();
  return path;
}

/**
 * Aplica una migración 2 con `up` sobre una base en versión 1 y devuelve el resultado y el estado del archivo. Con
 * `fullDisk`, la conexión queda limitada a unas pocas páginas más de las que tiene, para simular un disco lleno.
 */
function applyV2(up: (connection: MigrationConnection) => undefined, fullDisk = false) {
  const path = migratedPath();
  const db = raw(path);
  if (fullDisk) limitPages(db);
  const migration: AppDbMigration = { version: 2, name: 'probe', up };
  const result = applyMigration(db, migration);
  const inTransaction = db.inTransaction;
  db.close();
  return { result, inTransaction, version: rawVersion(path), tables: tableNames(path) };
}

describe('MigrationSession', () => {
  it('records the first failure, refuses every call after it, and refuses every call after close', () => {
    const db = raw(migratedPath());
    db.exec('BEGIN IMMEDIATE');
    const failing = new MigrationSession(db);
    const closed = new MigrationSession(db);

    expect(failing.failure).toBeUndefined();
    expect(() => {
      failing.connection.exec('not sql');
    }).toThrow();
    const first = failing.failure;
    expect(() => {
      failing.connection.exec('CREATE TABLE later (x)');
    }).toThrow();
    expect(failing.failure).toBe(first);
    closed.close();
    expect(() => {
      closed.connection.exec('CREATE TABLE later (x)');
    }).toThrow();
    expect(closed.failure?.error).toBeInstanceOf(Error);
    db.exec('ROLLBACK');
    db.close();
  });
});

describe('the capability a migration receives', () => {
  it.each(['COMMIT', 'END', 'ROLLBACK', 'SAVEPOINT s', 'RELEASE s', 'PRAGMA foreign_keys = OFF', 'BEGIN'])(
    'refuses %s, so the migration cannot leave the transaction',
    (statement) => {
      const outcome = applyV2((connection) => {
        connection.exec('CREATE TABLE before_escape (x)');
        connection.exec(statement);
        connection.exec('CREATE TABLE after_escape (x)');
        return undefined;
      });

      expect(outcome.result).toEqual(FAILED_V2);
      expect(outcome.inTransaction).toBe(false);
      expect(outcome.version).toBe(1);
      expect(outcome.tables).not.toContain('before_escape');
      expect(outcome.tables).not.toContain('after_escape');
    },
  );

  it('refuses several statements in one text instead of running the first ones', () => {
    const outcome = applyV2((connection) => {
      connection.exec('CREATE TABLE a (x); CREATE TABLE b (x)');
    });

    expect(outcome.result).toEqual(FAILED_V2);
    expect(outcome.tables).not.toContain('a');
  });

  it('fails the migration even when up catches the error of one of its statements and goes on', () => {
    const outcome = applyV2((connection) => {
      try {
        connection.exec('COMMIT');
      } catch {
        // La migración intenta esconder la falla; la sesión ya la registró.
      }
      connection.exec('CREATE TABLE after (x)');
      return undefined;
    });

    expect(outcome.result).toEqual(FAILED_V2);
    expect(outcome.tables).not.toContain('after');
  });

  it('does not keep writing in autocommit after SQLite rolled the transaction back on a full disk', () => {
    // El tope de páginas se fija en la conexión antes de migrar: una migración no puede correr ningún PRAGMA.
    const outcome = applyV2((connection) => {
      connection.exec('CREATE TABLE big (b BLOB)');
      try {
        connection.prepare('INSERT INTO big VALUES (?)').run(Buffer.alloc(LARGE_BLOB_BYTES));
      } catch {
        // Con SQLITE_FULL, SQLite puede deshacer la transacción: lo que siga iría en autocommit.
      }
      connection.exec('CREATE TABLE escaped_after_full (x)');
      return undefined;
    }, true);

    expect(outcome.result).toEqual({ ...FAILED_V2, error: { ...FAILED_V2.error, storageCode: 'SQLITE_FULL' } });
    expect(outcome.version).toBe(1);
    expect(outcome.tables).not.toContain('escaped_after_full');
  });

  it('revokes a statement that the migration kept for later', () => {
    const path = migratedPath();
    const db = raw(path);
    let kept: MigrationStatement | undefined;
    const keeps: AppDbMigration = {
      version: 2,
      name: 'keeps',
      up: (connection) => {
        connection.exec('CREATE TABLE kept (x)');
        kept = connection.prepare('INSERT INTO kept VALUES (?)');
        return undefined;
      },
    };

    expect(applyMigration(db, keeps)).toEqual({ ok: true, value: undefined });
    expect(() => {
      kept?.run(1);
    }).toThrow();
    expect(db.prepare('SELECT count(*) FROM kept').pluck().get()).toBe(0);
    db.close();
  });

  it('reads the first row with get, and undefined when there is none', () => {
    let rows: unknown[] = [];
    const outcome = applyV2((connection) => {
      connection.exec('CREATE TABLE r (a, b)');
      const select = connection.prepare('SELECT a, b FROM r');
      const empty = select.get();
      connection.prepare('INSERT INTO r VALUES (?, ?)').run('x', 1n);
      rows = [empty, select.get()];
      return undefined;
    });

    expect(outcome.result).toEqual({ ok: true, value: undefined });
    expect(rows).toEqual([undefined, { a: 'x', b: 1 }]);
  });

  it('fails the migration when get runs a statement that returns no rows', () => {
    const outcome = applyV2((connection) => {
      connection.exec('CREATE TABLE r (a)');
      connection.prepare('INSERT INTO r VALUES (1)').get();
      return undefined;
    });

    expect(outcome.result).toMatchObject(FAILED_V2);
    expect(outcome.tables).not.toContain('r');
  });

  it.each(["SELECT 'unterminated", 'SELECT "unterminated', 'SELECT 1 /* */ ; COMMIT'])(
    'fails the migration on %s, which SQLite or better-sqlite3 refuses to compile',
    (statement) => {
      const outcome = applyV2((connection) => {
        connection.exec('CREATE TABLE before_bad (x)');
        connection.exec(statement);
        return undefined;
      });

      expect(outcome.result).toMatchObject(FAILED_V2);
      expect(outcome.inTransaction).toBe(false);
      expect(outcome.version).toBe(1);
      expect(outcome.tables).not.toContain('before_bad');
    },
  );

  it('fails a migration that returns a value, without throwing, and swallows a late rejection', async () => {
    const outcome = applyV2(() => Promise.reject(new Error('late')) as unknown as undefined);
    await new Promise((resolve) => setImmediate(resolve));

    expect(outcome.result).toEqual(FAILED_V2);
    expect(outcome.version).toBe(1);
  });

  it('fails a migration that returns a hostile proxy, without touching it', () => {
    const hostile = new Proxy(
      {},
      {
        get: () => {
          throw new Error('trap');
        },
        getPrototypeOf: () => {
          throw new Error('trap');
        },
      },
    );

    expect(applyV2(() => hostile as unknown as undefined).result).toEqual(FAILED_V2);
  });
});
