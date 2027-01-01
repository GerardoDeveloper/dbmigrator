// Segunda ronda adversarial de la capacidad de migración (001 T042, §26.1 paso 4: «cada una en transacción»). Busca
// vías de escapar de la transacción o de dejar la base a medias que la regla «solo lectura y sin filas» no cubre
// (PRAGMA que cambian la conexión y devuelven filas, PRAGMA que escriben la cabecera, la tabla del mecanismo), y
// migraciones legítimas que la capacidad rechaza por error (REINDEX, reconstruir una tabla con claves foráneas).
import { isDeepStrictEqual } from 'node:util';

import { afterEach, describe, expect, it } from 'vitest';

import type { AppDbMigration, MigrationConnection } from '@infrastructure/app-db/AppDbMigration';
import { applyMigration } from '@infrastructure/app-db/applyMigration';
import { FOUNDATION_MIGRATIONS } from '@infrastructure/app-db/migrations/foundation';
import { openAppDb } from '@infrastructure/app-db/openAppDb';

import { raw, rawVersion, removeTempDirs, tableNames, tempDbPath } from './app-db-fixtures.ts';

const FAILED_V2 = { ok: false, error: { code: 'migration_failed', version: 2 } };
const OK = { ok: true, value: undefined };

afterEach(removeTempDirs);

/** Base en versión 1, cerrada. */
function migratedPath(): string {
  const path = tempDbPath();
  const db = openAppDb({ path, migrations: FOUNDATION_MIGRATIONS });
  if (!db.ok) throw new Error('setup failed');
  db.value.connection.close();
  return path;
}

/** Aplica una migración 2 sobre una base en versión 1 y devuelve el resultado, la conexión (abierta) y la ruta. */
function applyV2(up: (connection: MigrationConnection) => undefined) {
  const path = migratedPath();
  const db = raw(path);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  const migration: AppDbMigration = { version: 2, name: 'probe', up };
  return { result: applyMigration(db, migration), db, path };
}

/** Migración `version` con un `up` dado. */
function migration(version: number, up: (connection: MigrationConnection) => undefined): AppDbMigration {
  return { version, name: `m${String(version)}`, up };
}

describe('connection settings a migration must not leave behind', () => {
  // Estos PRAGMA devuelven una fila y SQLite los marca de solo lectura: pasan la regla de la capacidad. Pero no son
  // transaccionales: cambian la conexión y un ROLLBACK no los deshace. La migración «escapa» de la transacción.
  it.each([
    ['locking_mode', 'PRAGMA locking_mode = EXCLUSIVE'],
    ['busy_timeout', 'PRAGMA busy_timeout = 0'],
    ['wal_autocheckpoint', 'PRAGMA wal_autocheckpoint = 0'],
    ['journal_size_limit', 'PRAGMA journal_size_limit = 1'],
    ['secure_delete', 'PRAGMA secure_delete = ON'],
    ['mmap_size', 'PRAGMA mmap_size = 4096'],
  ])('does not let a failed migration change %s for the rest of the connection', (name, statement) => {
    const path = migratedPath();
    const db = raw(path);
    const before: unknown = db.pragma(name, { simple: true });
    const result = applyMigration(
      db,
      migration(2, (connection) => {
        connection.exec(statement);
        throw new Error('boom');
      }),
    );
    const after: unknown = db.pragma(name, { simple: true });
    db.close();

    expect(result).toEqual(FAILED_V2);
    // Esperado: la falla deshace todo lo que hizo la migración; obtenido: el ajuste de conexión sobrevive al ROLLBACK.
    expect(after).toEqual(before);
  });

  it('fails a migration that tries to lock every other connection out of the App DB, and others can still read', () => {
    const path = tempDbPath();
    const opened = openAppDb({
      path,
      migrations: [
        ...FOUNDATION_MIGRATIONS,
        migration(2, (connection) => {
          connection.exec('PRAGMA locking_mode = EXCLUSIVE');
          connection.exec('CREATE TABLE t2 (x)');
        }),
      ],
    });
    if (opened.ok) opened.value.connection.close();
    const other = raw(path, true);
    let readError: unknown;
    try {
      other.prepare('SELECT count(*) FROM settings').pluck().get();
    } catch (error) {
      readError = error;
    } finally {
      other.close();
    }

    // Esperado: la migración falla (ningún PRAGMA dentro de una migración) y la base sigue legible desde afuera.
    expect(opened).toEqual(FAILED_V2);
    expect(readError).toBeUndefined();
  });

  it('refuses writing the schema cookie, which SQLite documents as a way to corrupt the database', () => {
    const { result, db, path } = applyV2((connection) => {
      connection.exec('PRAGMA schema_version = 1');
      return undefined;
    });
    db.close();

    // `PRAGMA schema_version = N` no es de solo lectura (escribe la cabecera) y no devuelve filas: pasa la regla.
    expect(result).toEqual(FAILED_V2);
    expect(rawVersion(path)).toBe(1);
  });

  it.each([
    'PRAGMA writable_schema = ON',
    'PRAGMA query_only = 1',
    'PRAGMA defer_foreign_keys = ON',
    "ATTACH ':memory:' AS other",
    '/* nothing here */ COMMIT',
    'COMMIT -- trailing',
    '  rollback  ;  ',
  ])('refuses %s and leaves version 1 intact', (statement) => {
    const { result, db, path } = applyV2((connection) => {
      connection.exec('CREATE TABLE before_escape (x)');
      connection.exec(statement);
      connection.exec('CREATE TABLE after_escape (x)');
      return undefined;
    });
    const inTransaction = db.inTransaction;
    db.close();

    expect(result).toEqual(FAILED_V2);
    expect(inTransaction).toBe(false);
    expect(rawVersion(path)).toBe(1);
    expect(tableNames(path)).not.toContain('before_escape');
  });
});

describe('PRAGMA that SQLite applies while preparing', () => {
  // SQLite aplica varios PRAGMA al compilarlos (`sqlite3_prepare`), no al ejecutarlos: la capacidad los rechaza
  // después de `db.prepare`, cuando el ajuste ya quedó puesto en la conexión.
  it.each([
    ['query_only', 'PRAGMA query_only = 1'],
    ['writable_schema', 'PRAGMA writable_schema = ON'],
    ['legacy_alter_table', 'PRAGMA legacy_alter_table = ON'],
    ['recursive_triggers', 'PRAGMA recursive_triggers = ON'],
  ])('leaves %s as it was after refusing it', (name, statement) => {
    const path = migratedPath();
    const db = raw(path);
    const before: unknown = db.pragma(name, { simple: true });
    const result = applyMigration(
      db,
      migration(2, (connection) => {
        connection.exec(statement);
        return undefined;
      }),
    );
    const after: unknown = db.pragma(name, { simple: true });
    db.close();

    expect(result).toEqual(FAILED_V2);
    // Esperado: un PRAGMA rechazado no tiene efecto; obtenido: quedó aplicado en la conexión.
    expect(after).toEqual(before);
  });
});

describe('statements that end the transaction on their own', () => {
  it.each([
    ['a trigger that raises ROLLBACK', "CREATE TRIGGER stop BEFORE INSERT ON t BEGIN SELECT RAISE(ROLLBACK, 'x'); END"],
    ['INSERT OR ROLLBACK on a conflict', 'CREATE UNIQUE INDEX t_x ON t (x)'],
  ])('fails the whole migration after %s, even when up swallows the error', (_case, setupStatement) => {
    const { result, db, path } = applyV2((connection) => {
      connection.exec('CREATE TABLE t (x)');
      connection.exec('INSERT INTO t VALUES (1)');
      connection.exec(setupStatement);
      try {
        connection.exec('INSERT OR ROLLBACK INTO t VALUES (1)');
      } catch {
        // La migración se traga el error y sigue: la capacidad no tiene que dejarla escribir en autocommit.
      }
      try {
        connection.exec('CREATE TABLE after_rollback (x)');
      } catch {
        // Idem.
      }
      return undefined;
    });
    db.close();

    expect(result).toMatchObject(FAILED_V2);
    expect(rawVersion(path)).toBe(1);
    expect(tableNames(path)).not.toContain('t');
    expect(tableNames(path)).not.toContain('after_rollback');
  });
});

describe('the table that belongs to the mechanism', () => {
  it.each([
    ['deletes the version row', 'DELETE FROM schema_version'],
    ['adds a second version row', 'INSERT INTO schema_version VALUES (9)'],
  ])('fails a migration that %s instead of committing a database nobody can open', (_case, statement) => {
    const { result, db, path } = applyV2((connection) => {
      connection.exec(statement);
      return undefined;
    });
    db.close();
    const reopened = openAppDb({ path, migrations: [...FOUNDATION_MIGRATIONS, migration(2, () => undefined)] });
    if (reopened.ok) reopened.value.connection.close();

    // Esperado: migration_failed y la versión 1 intacta; obtenido: COMMIT de una base con 0 o 2 filas de versión.
    expect(result).toEqual(FAILED_V2);
    expect(reopened.ok).toBe(true);
  });
});

describe('legitimate migrations', () => {
  it('creates a table with an index, alters it and copies rows with INSERT … SELECT', () => {
    const { result, db, path } = applyV2((connection) => {
      connection.exec('CREATE TABLE items (id INTEGER PRIMARY KEY, name TEXT NOT NULL);');
      connection.exec('CREATE INDEX items_name ON items (name) -- lookups by name');
      connection.exec('ALTER TABLE items ADD COLUMN note TEXT');
      connection.exec('ALTER TABLE items RENAME COLUMN note TO remark');
      connection.exec("INSERT INTO items (name) SELECT 'k:' || key FROM settings");
      return undefined;
    });
    db.close();

    expect(result).toEqual(OK);
    expect(rawVersion(path)).toBe(2);
    expect(tableNames(path)).toContain('items');
  });

  it('reads and writes row by row with get and RETURNING', () => {
    const { result, db } = applyV2((connection) => {
      connection.exec('CREATE TABLE src (x INTEGER)');
      const insert = connection.prepare('INSERT INTO src VALUES (?)');
      for (let value = 1; value <= 3; value += 1) insert.run(value);
      const count = connection.prepare('SELECT count(*) AS n FROM src');
      const returned = connection.prepare('INSERT INTO src VALUES (?) RETURNING x').get(7);
      if (!isDeepStrictEqual(count.get(), { n: 4 }) || !isDeepStrictEqual(returned, { x: 7 })) {
        throw new Error('unexpected read');
      }
      connection.exec('UPDATE src SET x = x * 2');
      return undefined;
    });
    const total: unknown = db.prepare('SELECT sum(x) FROM src').pluck().get();
    db.close();

    expect(result).toEqual(OK);
    expect(total).toBe(26);
  });

  it.each(['PRAGMA foreign_key_check', 'PRAGMA table_info(settings)'])(
    'refuses %s inside a migration: the mechanism checks foreign keys and the schema is in sqlite_schema',
    (statement) => {
      const { result, db, path } = applyV2((connection) => {
        connection.prepare(statement).get();
        return undefined;
      });
      db.close();

      expect(result).toEqual(FAILED_V2);
      expect(rawVersion(path)).toBe(1);
    },
  );

  it('reads the schema from sqlite_schema', () => {
    let seen: unknown;
    const { result, db } = applyV2((connection) => {
      seen = connection.prepare("SELECT name FROM sqlite_schema WHERE type = 'table' AND name = ?").get('settings');
      return undefined;
    });
    db.close();

    expect(result).toEqual(OK);
    expect(seen).toEqual({ name: 'settings' });
  });

  it('rebuilds a table that nothing references, in the documented SQLite order', () => {
    const { result, db } = applyV2((connection) => {
      connection.exec("INSERT INTO settings VALUES ('a', 'b', '2027-01-01T00:00:00.000Z')");
      connection.exec(
        'CREATE TABLE settings_new (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL, x)',
      );
      connection.exec('INSERT INTO settings_new (key, value, updated_at) SELECT key, value, updated_at FROM settings');
      connection.exec('DROP TABLE settings');
      connection.exec('ALTER TABLE settings_new RENAME TO settings');
      return undefined;
    });
    const rows: unknown = db.prepare('SELECT count(*) FROM settings').pluck().get();
    db.close();

    expect(result).toEqual(OK);
    expect(rows).toBe(1);
  });

  it.each(['REINDEX', 'REINDEX r_x', 'REINDEX NOCASE'])('accepts %s, which SQLite may mark read-only', (statement) => {
    const { result, db } = applyV2((connection) => {
      connection.exec('CREATE TABLE r (x TEXT)');
      connection.exec('CREATE INDEX r_x ON r (x)');
      connection.exec(statement);
      return undefined;
    });
    db.close();

    // Esperado: REINDEX es una migración válida (por ejemplo, tras cambiar una intercalación); obtenido: la capacidad
    // lo confunde con control de transacción porque `readonly && !reader`.
    expect(result).toEqual(OK);
  });

  it('rebuilds a table that another one references with a foreign key (SQLite 12-step procedure)', () => {
    const path = tempDbPath();
    const parentAndChild = migration(2, (connection) => {
      connection.exec('CREATE TABLE parent (id INTEGER PRIMARY KEY, a TEXT)');
      connection.exec('CREATE TABLE child (parent_id INTEGER NOT NULL REFERENCES parent (id))');
      connection.exec("INSERT INTO parent VALUES (1, 'x')");
      connection.exec('INSERT INTO child VALUES (1)');
    });
    const rebuild = migration(3, (connection) => {
      connection.exec('CREATE TABLE parent_new (id INTEGER PRIMARY KEY, a TEXT NOT NULL)');
      connection.exec('INSERT INTO parent_new (id, a) SELECT id, a FROM parent');
      connection.exec('DROP TABLE parent');
      connection.exec('ALTER TABLE parent_new RENAME TO parent');
    });
    const opened = openAppDb({ path, migrations: [...FOUNDATION_MIGRATIONS, parentAndChild, rebuild] });
    if (opened.ok) opened.value.connection.close();

    // Esperado: la reconstrucción documentada de SQLite (claves foráneas apagadas durante la migración y
    // `foreign_key_check` antes del COMMIT) funciona; obtenido: con `foreign_keys = ON` fijado antes de BEGIN, y
    // `PRAGMA foreign_keys` rechazado (además de no tener efecto dentro de una transacción), el DROP falla siempre.
    expect(opened.ok ? 'ok' : opened.error).toBe('ok');
  });
});
