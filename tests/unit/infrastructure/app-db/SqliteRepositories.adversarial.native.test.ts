// Pruebas adversariales de los Repository de la App DB (001 T042, §14, FR-017): Unicode difícil (sustitutos sueltos,
// NUL), relojes fuera del rango ISO, datos que el esquema acepta pero JSON no conserva, cursores sobre un `rowid`
// enorme, dos conexiones escribiendo el mismo borrador, uso después de cerrar y contaminación de prototipos.
import * as fc from 'fast-check';
import { afterEach, describe, expect, it } from 'vitest';
import { z } from 'zod';

import type { DraftId } from '@domain/value-objects/Identifier';
import { FOUNDATION_MIGRATIONS } from '@infrastructure/app-db/migrations/foundation';
import { openAppDb } from '@infrastructure/app-db/openAppDb';
import { SqliteDraftRepository } from '@infrastructure/app-db/SqliteDraftRepository';
import { SqliteSettingsRepository } from '@infrastructure/app-db/SqliteSettingsRepository';

import { FakeClock } from '../../../support/clock.ts';
import { SequentialIdGenerator } from '../../../support/ids.ts';
import { raw, removeTempDirs, tempDbPath } from './app-db-fixtures.ts';

const T0 = Date.UTC(2027, 0, 1);
// Primer instante que `toISOString` escribe con año de seis cifras (+010000): fuera de lo que acepta `z.iso.datetime`.
const YEAR_10000 = Date.UTC(10_000, 0, 1);
const connections: { close: () => void; open: boolean }[] = [];

afterEach(() => {
  for (const db of connections.splice(0)) if (db.open) db.close();
  removeTempDirs();
});

function openDb(path = tempDbPath()) {
  const opened = openAppDb({ path, migrations: FOUNDATION_MIGRATIONS });
  if (!opened.ok) throw new Error('setup failed');
  connections.push(opened.value.connection);
  return { db: opened.value.connection, path };
}

function drafts<T>(schema: z.ZodType<T>, clockMs = T0) {
  const { db, path } = openDb();
  return { repo: new SqliteDraftRepository(db, { clock: new FakeClock(clockMs), schema }), db, path };
}

/**
 * Resume una escritura y su lectura: `rejected` si la escritura dio `invalid_data`, `same` si la lectura devolvió lo
 * escrito como válido, y si no, qué pasó. Así la prueba compara un resultado, sin aserciones condicionales.
 */
function roundTrip(
  saved: { ok: boolean; error?: { code: string } },
  read: () => { ok: boolean; value?: { status: string } | undefined },
  same: (value: unknown) => boolean,
): string {
  if (!saved.ok) return saved.error?.code === 'invalid_data' ? 'rejected' : `save failed ${String(saved.error?.code)}`;
  const result = read();
  if (!result.ok || result.value === undefined) return 'read failed';
  if (result.value.status !== 'valid') return `read ${result.value.status}`;
  return same(result.value) ? 'same' : 'changed';
}

describe('SqliteSettingsRepository with difficult text', () => {
  it('keeps two keys that differ only in a lone surrogate apart, or rejects them', () => {
    const { db } = openDb();
    const repo = new SqliteSettingsRepository(db, new FakeClock(T0));
    const first = repo.set('\uD800', 'first');
    const second = repo.set('\uDC00', 'second');
    const outcome = roundTrip(
      first.ok ? second : first,
      () => repo.get('\uD800'),
      (entry) => (entry as { value: string }).value === 'first',
    );

    // O se rechazan (no son UTF-8 válido) o cada una conserva su valor: nunca una pisa a la otra.
    expect(['rejected', 'same']).toContain(outcome);
  });

  it('reads back exactly the value it accepted, any UTF-16 code unit included (property)', async () => {
    const { db } = openDb();
    const repo = new SqliteSettingsRepository(db, new FakeClock(T0));
    await fc.assert(
      fc.property(
        fc.string({
          unit: fc.integer({ min: 0, max: 0xffff }).map((code) => String.fromCharCode(code)),
          maxLength: 20,
        }),
        (value) => {
          const written = repo.set('p', value);
          if (!written.ok) return written.error.code === 'invalid_data';
          const read = repo.get('p');
          return read.ok && read.value?.status === 'valid' && read.value.value === value;
        },
      ),
      { seed: 42, numRuns: 200 },
    );
  });

  it('keeps NUL, a BOM, combining marks, emoji and RTL text in keys and values exactly', () => {
    const { db } = openDb();
    const repo = new SqliteSettingsRepository(db, new FakeClock(T0));
    const text = 'a\u0000b\uFEFFe\u0301\u{1F600}\u05D0\u202E';
    expect(repo.set(text, text)).toEqual({ ok: true, value: undefined });
    expect(repo.get(text)).toMatchObject({ ok: true, value: { status: 'valid', key: text, value: text } });
    expect(repo.get('a')).toEqual({ ok: true, value: undefined });
  });
});

describe('Repositories with a clock outside the ISO range', () => {
  it('does not write a setting that its own read then reports as damaged', () => {
    const { db } = openDb();
    const repo = new SqliteSettingsRepository(db, new FakeClock(YEAR_10000));
    const written = repo.set('k', 'v');
    const outcome = roundTrip(
      written,
      () => repo.get('k'),
      (entry) => (entry as { value: string }).value === 'v',
    );

    // O rechaza la escritura o la lectura devuelve lo escrito como válido.
    expect(['save failed storage_failed', 'rejected', 'same']).toContain(outcome);
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, -8.64e15 - 1])('fails without throwing with a clock at %s', (ms) => {
    const { db } = openDb();
    // Fuera del contrato de Clock (enteros): FakeClock no lo admite, así que va un reloj a mano.
    const settings = new SqliteSettingsRepository(db, { now: () => ms });
    expect(settings.set('k', 'v')).toMatchObject({ ok: false, error: { code: 'storage_failed' } });
    expect(settings.get('k')).toEqual({ ok: true, value: undefined });
  });
});

describe('SqliteDraftRepository round trip', () => {
  it('never accepts a draft that it will later read as damaged (schema with Date)', () => {
    const { repo } = drafts(z.object({ at: z.date() }));
    const id = new SequentialIdGenerator().next('DraftId');
    const saved = repo.save({ id, name: null, data: { at: new Date(T0) } });

    expect(['rejected', 'same']).toContain(
      roundTrip(
        saved,
        () => repo.get(id),
        () => true,
      ),
    );
  });

  it('never accepts a draft whose schema transforms it into something it cannot read back', () => {
    const { repo } = drafts(z.string().transform((text) => text.length));
    const id = new SequentialIdGenerator().next('DraftId');
    const saved = repo.save({ id, name: null, data: 'abc' as unknown as number });

    expect(['rejected', 'same']).toContain(
      roundTrip(
        saved,
        () => repo.get(id),
        () => true,
      ),
    );
  });

  it('does not turn -0 into 0 silently', () => {
    const { repo } = drafts(z.object({ n: z.number() }));
    const id = new SequentialIdGenerator().next('DraftId');
    const saved = repo.save({ id, name: null, data: { n: -0 } });
    const same = (entry: unknown): boolean => Object.is((entry as { data: { n: number } }).data.n, -0);

    expect(['rejected', 'same']).toContain(roundTrip(saved, () => repo.get(id), same));
  });

  it('keeps the name it accepted, lone surrogates included', () => {
    const { repo } = drafts(z.unknown());
    const id = new SequentialIdGenerator().next('DraftId');
    const saved = repo.save({ id, name: 'a\uD800b', data: {} });
    const same = (entry: unknown): boolean => (entry as { name: string }).name === 'a\uD800b';

    expect(['rejected', 'same']).toContain(roundTrip(saved, () => repo.get(id), same));
  });

  it('reads back every JSON value it accepted, deeply equal (property)', async () => {
    const { repo } = drafts(z.json());
    const ids = new SequentialIdGenerator();
    await fc.assert(
      fc.property(fc.jsonValue({ maxDepth: 3 }), (data) => {
        const id = ids.next('DraftId');
        const saved = repo.save({ id, name: null, data: data as z.infer<ReturnType<typeof z.json>> });
        if (!saved.ok) return saved.error.code === 'invalid_data';
        const read = repo.get(id);
        return read.ok && read.value?.status === 'valid' && JSON.stringify(read.value.data) === JSON.stringify(data);
      }),
      { seed: 7, numRuns: 200 },
    );
  });

  it('rejects bigint and cyclic data as invalid_data without writing', () => {
    const { repo, db } = drafts(z.unknown());
    const ids = new SequentialIdGenerator();
    const cyclic: Record<string, unknown> = {};
    cyclic['self'] = cyclic;
    for (const data of [{ n: 1n }, cyclic, () => 1]) {
      expect(repo.save({ id: ids.next('DraftId'), name: null, data })).toEqual({
        ok: false,
        error: { code: 'invalid_data' },
      });
    }
    expect(db.prepare('SELECT count(*) FROM drafts').pluck().get()).toBe(0);
  });

  it('does not pollute Object.prototype when it reads a stored __proto__ key', () => {
    const { repo, db } = drafts(z.record(z.string(), z.unknown()));
    const id = new SequentialIdGenerator().next('DraftId');
    db.prepare(`INSERT INTO drafts VALUES (?, NULL, '{"__proto__":{"polluted":1}}', '2027-01-01T00:00:00.000Z')`).run(
      id,
    );
    repo.get(id);
    expect(({} as { polluted?: unknown }).polluted).toBeUndefined();
  });
});

describe('SqliteDraftRepository pages with a huge rowid', () => {
  it('walks each draft once and stops, even when a rowid is beyond the safe integers', () => {
    const { repo, db } = drafts(z.unknown());
    const ids = new SequentialIdGenerator();
    repo.save({ id: ids.next('DraftId'), name: null, data: {} });
    // Un `rowid` de 2^60 (posible en SQLite, por ejemplo en una base restaurada o editada a mano).
    db.prepare(`INSERT INTO drafts (rowid, id, name, data, updated_at) VALUES (?, ?, NULL, '{}', ?)`).run(
      2n ** 60n,
      ids.next('DraftId'),
      '2027-01-01T00:00:00.000Z',
    );
    const seen: unknown[] = [];
    let after: string | undefined;
    let outcome = 'exhausted';
    for (let page = 0; page < 10; page += 1) {
      const result = repo.list(after === undefined ? { limit: 1 } : { after, limit: 1 });
      if (!result.ok) {
        outcome = `error ${result.error.code}`;
        break;
      }
      seen.push(...result.value.entries);
      if (result.value.next === null) {
        outcome = 'done';
        break;
      }
      after = result.value.next;
    }

    expect(outcome).toBe('done');
    expect(seen).toHaveLength(2);
  });
});

describe('SqliteDraftRepository with two connections and after closing', () => {
  it('keeps the last write when two connections save the same draft', () => {
    const { db, path } = openDb();
    const other = raw(path);
    connections.push(other);
    const id = new SequentialIdGenerator().next('DraftId');
    const schema = z.object({ by: z.string() });
    const first = new SqliteDraftRepository(db, { clock: new FakeClock(T0), schema });
    const second = new SqliteDraftRepository(other, { clock: new FakeClock(T0 + 1), schema });

    expect(first.save({ id, name: null, data: { by: 'first' } }).ok).toBe(true);
    expect(second.save({ id, name: null, data: { by: 'second' } }).ok).toBe(true);
    expect(first.get(id)).toMatchObject({ ok: true, value: { status: 'valid', data: { by: 'second' } } });
    expect(db.prepare('SELECT count(*) FROM drafts').pluck().get()).toBe(1);
  });

  it('reports storage_failed from every method of both Repositories after the connection is closed', () => {
    const { db } = openDb();
    const settings = new SqliteSettingsRepository(db, new FakeClock(T0));
    const repo = new SqliteDraftRepository(db, { clock: new FakeClock(T0), schema: z.unknown() });
    db.close();
    const id = 'not-an-id' as DraftId;

    for (const call of [
      () => settings.get('k'),
      () => settings.set('k', 'v'),
      () => repo.get(id),
      () => repo.delete(id),
      () => repo.list({ limit: 1 }),
    ]) {
      expect(call()).toMatchObject({ ok: false, error: { code: 'storage_failed' } });
    }
  });

  it.each([
    ['a non string key', 5 as unknown as string],
    ['a null value', null as unknown as string],
    ['an object value', {} as unknown as string],
  ])('returns an error instead of throwing for %s', (_case, input) => {
    const { db } = openDb();
    const settings = new SqliteSettingsRepository(db, new FakeClock(T0));
    expect(() => settings.set(input, input)).not.toThrow();
    expect(settings.set(input, input).ok).toBe(false);
  });
});
