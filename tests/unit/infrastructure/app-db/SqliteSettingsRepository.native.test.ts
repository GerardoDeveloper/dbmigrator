// Repository de configuración sobre la App DB real (001 T042, §14 `settings`, FR-017): guarda y reemplaza con la hora
// del reloj, valida la fila con Zod al leer y marca como dañada una fila que no pasa, sin descartarla.
import { afterEach, describe, expect, it } from 'vitest';

import { FOUNDATION_MIGRATIONS } from '@infrastructure/app-db/migrations/foundation';
import { openAppDb } from '@infrastructure/app-db/openAppDb';
import { MAX_SETTING_KEY_LENGTH, SqliteSettingsRepository } from '@infrastructure/app-db/SqliteSettingsRepository';

import { FakeClock } from '../../../support/clock.ts';
import { removeTempDirs, tempDbPath } from './app-db-fixtures.ts';

const T0 = Date.UTC(2027, 0, 1);
const connections: { close: () => void }[] = [];

afterEach(() => {
  for (const connection of connections.splice(0)) connection.close();
  removeTempDirs();
});

function setup(): {
  readonly repo: SqliteSettingsRepository;
  readonly clock: FakeClock;
  readonly db: import('better-sqlite3').Database;
} {
  const opened = openAppDb({ path: tempDbPath(), migrations: FOUNDATION_MIGRATIONS });
  if (!opened.ok) throw new Error('setup failed');
  connections.push(opened.value.connection);
  const clock = new FakeClock(T0);
  return { repo: new SqliteSettingsRepository(opened.value.connection, clock), clock, db: opened.value.connection };
}

describe('SqliteSettingsRepository', () => {
  it('returns undefined for a missing key', () => {
    expect(setup().repo.get('theme')).toEqual({ ok: true, value: undefined });
  });

  it('stores a value with the clock time and replaces it with a later one', () => {
    const { repo, clock } = setup();
    expect(repo.set('theme', 'dark')).toEqual({ ok: true, value: undefined });
    clock.advance(1000);
    repo.set('theme', 'light');

    expect(repo.get('theme')).toEqual({
      ok: true,
      value: { status: 'valid', key: 'theme', value: 'light', updatedAt: '2027-01-01T00:00:01.000Z' },
    });
  });

  it('keeps text exactly, including an empty value and characters outside ASCII', () => {
    const { repo } = setup();
    repo.set('empty', '');
    repo.set('lang', 'es-AR ñ \u{1F600}');

    expect(repo.get('empty')).toMatchObject({ value: { value: '' } });
    expect(repo.get('lang')).toMatchObject({ value: { value: 'es-AR ñ \u{1F600}' } });
  });

  it('rejects an empty or overlong key without writing it', () => {
    const { repo } = setup();

    expect(repo.set('', 'x')).toEqual({ ok: false, error: { code: 'invalid_data' } });
    expect(repo.set('k'.repeat(MAX_SETTING_KEY_LENGTH + 1), 'x')).toEqual({
      ok: false,
      error: { code: 'invalid_data' },
    });
    expect(repo.set('k'.repeat(MAX_SETTING_KEY_LENGTH), 'x').ok).toBe(true);
  });

  it.each([
    // Con afinidad TEXT, SQLite guarda un número como texto: solo un BLOB conserva otro tipo en `value`.
    ['a timestamp stored as a number', "INSERT INTO settings VALUES ('bad', 'v', 42)"],
    ['a value stored as a blob', "INSERT INTO settings VALUES ('bad', x'00ff', '2027-01-01T00:00:00.000Z')"],
    ['a timestamp that is not ISO 8601', "INSERT INTO settings VALUES ('bad', 'v', 'yesterday')"],
  ])('marks %s as damaged instead of dropping it', (_case, sql) => {
    const { repo, db } = setup();
    db.exec(sql);

    expect(repo.get('bad')).toEqual({ ok: true, value: { status: 'damaged', key: 'bad', reason: 'invalid_row' } });
  });

  it('reports a failed write with the code of the store', () => {
    const { db } = setup();
    db.exec('BEGIN');
    db.exec("INSERT INTO settings VALUES ('lock', 'x', '2027-01-01T00:00:00.000Z')");
    // Otra conexión con el bloqueo de escritura tomado: la escritura falla con SQLITE_BUSY sin esperar.
    const other = openAppDb({ path: db.name, migrations: FOUNDATION_MIGRATIONS, busyTimeoutMs: 0 });
    if (!other.ok) throw new Error('second open failed');
    connections.push(other.value.connection);
    const blocked = new SqliteSettingsRepository(other.value.connection, new FakeClock(T0));

    expect(blocked.set('theme', 'dark')).toEqual({
      ok: false,
      error: { code: 'storage_failed', storageCode: 'SQLITE_BUSY' },
    });
    db.exec('ROLLBACK');
  });

  it('reports a failed read with the code of the store', () => {
    const { repo, db } = setup();
    db.close();

    expect(repo.get('theme')).toEqual({ ok: false, error: { code: 'storage_failed' } });
    connections.splice(0);
  });
});
