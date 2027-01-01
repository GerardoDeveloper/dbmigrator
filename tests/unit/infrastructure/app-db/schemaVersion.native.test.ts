// Lectura de `schema_version` (001 T042, §14, §26.3): una sola fila con un entero no negativo, validada con Zod; una
// base vacía es versión 0 y cualquier otra forma es una base que no es App DB. También la base dañada (FR-020).
import { openSync, writeSync, closeSync, statSync } from 'node:fs';

import { afterEach, describe, expect, it } from 'vitest';

import { FOUNDATION_MIGRATIONS } from '@infrastructure/app-db/migrations/foundation';
import { openAppDb } from '@infrastructure/app-db/openAppDb';
import { createSchemaVersion, readSchemaState, writeSchemaVersion } from '@infrastructure/app-db/schemaVersion';

import { digest, foundationPlus, raw, removeTempDirs, tableMigration, tempDbPath } from './app-db-fixtures.ts';

afterEach(removeTempDirs);

function stateAfter(setupSql: string): ReturnType<typeof readSchemaState> {
  const db = raw(tempDbPath());
  db.exec(setupSql);
  const state = readSchemaState(db);
  db.close();
  return state;
}

describe('readSchemaState', () => {
  it('reads an empty database as empty and a created table as version 0', () => {
    const db = raw(tempDbPath());
    expect(readSchemaState(db)).toEqual({ ok: true, value: { kind: 'empty' } });
    createSchemaVersion(db);
    expect(readSchemaState(db)).toEqual({ ok: true, value: { kind: 'versioned', version: 0 } });
    writeSchemaVersion(db, 7);
    expect(readSchemaState(db)).toEqual({ ok: true, value: { kind: 'versioned', version: 7 } });
    db.close();
  });

  it.each([
    ['no rows', 'CREATE TABLE schema_version (version INTEGER NOT NULL)'],
    ['two rows', 'CREATE TABLE schema_version (version INTEGER NOT NULL); INSERT INTO schema_version VALUES (1), (2)'],
    [
      'a negative version',
      'CREATE TABLE schema_version (version INTEGER NOT NULL); INSERT INTO schema_version VALUES (-1)',
    ],
    ['a text version', "CREATE TABLE schema_version (version); INSERT INTO schema_version VALUES ('1')"],
    ['a fractional version', 'CREATE TABLE schema_version (version); INSERT INTO schema_version VALUES (1.5)'],
    ['a column with another name', 'CREATE TABLE schema_version (v INTEGER); INSERT INTO schema_version VALUES (1)'],
    ['other tables only', 'CREATE TABLE customers (id INTEGER)'],
    ['a view named schema_version', 'CREATE VIEW schema_version AS SELECT 1 AS version'],
  ])('rejects a schema_version with %s as a database that is not an App DB', (_case, sql) => {
    expect(stateAfter(sql)).toEqual({ ok: false, error: { code: 'unrecognized_database' } });
  });
});

describe('openAppDb with a damaged database', () => {
  it('reports a corrupted database before copying or migrating it, and leaves it as it was', () => {
    const path = tempDbPath();
    const setup = openAppDb({ path, migrations: FOUNDATION_MIGRATIONS });
    if (!setup.ok) throw new Error('setup failed');
    const insert = setup.value.connection.prepare('INSERT INTO drafts VALUES (?, NULL, ?, ?)');
    for (let row = 0; row < 200; row += 1) insert.run(`id-${String(row)}`, 'x'.repeat(500), '2027-01-01T00:00:00.000Z');
    setup.value.connection.pragma('wal_checkpoint(TRUNCATE)');
    setup.value.connection.close();
    // Se pisan con basura las páginas del medio, que son del árbol de `drafts`: el encabezado y el esquema quedan sanos.
    const fd = openSync(path, 'r+');
    writeSync(fd, Buffer.alloc(8192, 0xa5), 0, 8192, Math.floor(statSync(path).size / 2));
    closeSync(fd);
    const before = digest(path);

    const result = openAppDb({ path, migrations: foundationPlus(tableMigration) });

    expect(result).toEqual({ ok: false, error: { code: 'corrupt' } });
    expect(digest(path)).toBe(before);
  });
});
