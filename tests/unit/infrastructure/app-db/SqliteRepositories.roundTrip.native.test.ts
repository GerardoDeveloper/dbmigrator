// Invariante de los Repository de la App DB (001 T042, §14, FR-017): lo que aceptan se lee igual, y lo que no pueden
// garantizar lo rechazan al escribir con un código. Textos con sustitutos sueltos, horas fuera de 0000–9999 y cursores
// sobre todo el rango de `rowid` de SQLite, incluidos los negativos y el máximo.
import { afterEach, describe, expect, it } from 'vitest';
import { z } from 'zod';

import type { DraftId } from '@domain/value-objects/Identifier';
import { FOUNDATION_MIGRATIONS } from '@infrastructure/app-db/migrations/foundation';
import { openAppDb } from '@infrastructure/app-db/openAppDb';
import { SqliteDraftRepository } from '@infrastructure/app-db/SqliteDraftRepository';
import { SqliteSettingsRepository } from '@infrastructure/app-db/SqliteSettingsRepository';

import { FakeClock } from '../../../support/clock.ts';
import { SequentialIdGenerator } from '../../../support/ids.ts';
import { removeTempDirs, tempDbPath } from './app-db-fixtures.ts';

const T0 = Date.UTC(2027, 0, 1);
const INVALID = { ok: false, error: { code: 'invalid_data' } };
const connections: { close: () => void; open: boolean }[] = [];

afterEach(() => {
  for (const db of connections.splice(0)) if (db.open) db.close();
  removeTempDirs();
});

function openDb() {
  const opened = openAppDb({ path: tempDbPath(), migrations: FOUNDATION_MIGRATIONS });
  if (!opened.ok) throw new Error('setup failed');
  connections.push(opened.value.connection);
  return opened.value.connection;
}

describe('SqliteSettingsRepository text that SQLite would change', () => {
  it('rejects a lone surrogate in the key or the value, and writes nothing', () => {
    const db = openDb();
    const repo = new SqliteSettingsRepository(db, new FakeClock(T0));

    expect(repo.set('a\uD800', 'v')).toEqual(INVALID);
    expect(repo.set('k', 'v\uDC00')).toEqual(INVALID);
    expect(db.prepare('SELECT count(*) FROM settings').pluck().get()).toBe(0);
  });

  it('does not find the U+FFFD row when asked for a key with a lone surrogate', () => {
    const repo = new SqliteSettingsRepository(openDb(), new FakeClock(T0));
    repo.set('\uFFFD', 'replacement');

    expect(repo.get('\uD800')).toEqual({ ok: true, value: undefined });
  });

  it('fails with storage_failed and writes nothing when the clock is past year 9999', () => {
    const db = openDb();
    const repo = new SqliteSettingsRepository(db, new FakeClock(Date.UTC(10_000, 0, 1)));

    expect(repo.set('k', 'v')).toEqual({ ok: false, error: { code: 'storage_failed' } });
    expect(repo.get('k')).toEqual({ ok: true, value: undefined });
  });
});

describe('SqliteDraftRepository text and time that SQLite would change', () => {
  it('rejects a lone surrogate in the name, a Date in the data and a clock past 9999', () => {
    const db = openDb();
    const ids = new SequentialIdGenerator();
    const loose = new SqliteDraftRepository(db, { clock: new FakeClock(T0), schema: z.unknown() });
    const late = new SqliteDraftRepository(db, { clock: new FakeClock(Date.UTC(10_000, 0, 1)), schema: z.unknown() });

    expect(loose.save({ id: ids.next('DraftId'), name: '\uDC00', data: {} })).toEqual(INVALID);
    expect(loose.save({ id: ids.next('DraftId'), name: null, data: { at: new Date(T0) } })).toEqual(INVALID);
    expect(late.save({ id: ids.next('DraftId'), name: null, data: {} })).toEqual({
      ok: false,
      error: { code: 'storage_failed' },
    });
    expect(db.prepare('SELECT count(*) FROM drafts').pluck().get()).toBe(0);
  });

  it('answers get and delete for an id with a lone surrogate without touching other rows', () => {
    const repo = new SqliteDraftRepository(openDb(), { clock: new FakeClock(T0), schema: z.unknown() });
    const odd = 'a\uD800' as DraftId;

    expect(repo.get(odd)).toEqual({ ok: true, value: undefined });
    expect(repo.delete(odd)).toEqual({ ok: true, value: false });
  });
});

describe('SqliteDraftRepository cursor over the whole rowid range', () => {
  const MIN_ROWID = -(2n ** 63n);
  const MAX_ROWID = 2n ** 63n - 1n;

  it('walks drafts at the minimum, negative, zero, positive and maximum rowid once each, in order', () => {
    const db = openDb();
    const repo = new SqliteDraftRepository(db, { clock: new FakeClock(T0), schema: z.unknown() });
    const ids = new SequentialIdGenerator();
    const insert = db.prepare(`INSERT INTO drafts (rowid, id, name, data, updated_at) VALUES (?, ?, NULL, '{}', ?)`);
    const rowids = [MIN_ROWID, -1n, 0n, 1n, 2n ** 53n + 1n, MAX_ROWID];
    const saved = rowids.map((rowid) => {
      const id = ids.next('DraftId');
      insert.run(rowid, id, '2027-01-01T00:00:00.000Z');
      return id;
    });
    const seen: unknown[] = [];
    let after: string | undefined;
    for (let page = 0; page <= rowids.length; page += 1) {
      const result = repo.list(after === undefined ? { limit: 1 } : { after, limit: 1 });
      if (!result.ok) throw new Error('list failed');
      seen.push(...result.value.entries.map((entry) => (entry as { id: string }).id));
      if (result.value.next === null) break;
      after = result.value.next;
    }

    expect(seen).toEqual(saved);
  });

  it.each([
    ['one past the largest cursor', String(2n ** 64n)],
    ['twenty-one digits', '1'.repeat(21)],
    ['a sign', '+1'],
  ])('rejects a cursor that is %s', (_case, after) => {
    const repo = new SqliteDraftRepository(openDb(), { clock: new FakeClock(T0), schema: z.unknown() });

    expect(repo.list({ after, limit: 1 })).toEqual(INVALID);
  });
});
