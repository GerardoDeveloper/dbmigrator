// Repository de borradores sobre la App DB real (001 T042, §14 `drafts`, FR-017): `data` se valida con el esquema
// inyectado al escribir y al leer; un registro dañado vuelve marcado, nunca se descarta; las páginas por cursor
// recorren todos los borradores una vez, sin OFFSET, con memoria acotada por página y trabajo lineal en total.
import { afterEach, describe, expect, it } from 'vitest';
import { z } from 'zod';

import type { DraftId } from '@domain/value-objects/Identifier';
import { FOUNDATION_MIGRATIONS } from '@infrastructure/app-db/migrations/foundation';
import { openAppDb } from '@infrastructure/app-db/openAppDb';
import { MAX_DRAFT_PAGE, SqliteDraftRepository } from '@infrastructure/app-db/SqliteDraftRepository';

import { FakeClock } from '../../../support/clock.ts';
import { SequentialIdGenerator } from '../../../support/ids.ts';
import { assertScale, MIN_SCALE_SIZE } from '../../../support/scale.ts';
import { removeTempDirs, tempDbPath } from './app-db-fixtures.ts';

const T0 = Date.UTC(2027, 0, 1);
const PLAN = z.object({ tables: z.array(z.string()) });
type Plan = z.infer<typeof PLAN>;
const connections: { close: () => void }[] = [];

afterEach(() => {
  for (const connection of connections.splice(0)) connection.close();
  removeTempDirs();
});

function setup<T>(schema: z.ZodType<T>) {
  const opened = openAppDb({ path: tempDbPath(), migrations: FOUNDATION_MIGRATIONS });
  if (!opened.ok) throw new Error('setup failed');
  const db = opened.value.connection;
  connections.push(db);
  const clock = new FakeClock(T0);
  return { repo: new SqliteDraftRepository(db, { clock, schema }), db, clock, ids: new SequentialIdGenerator() };
}

function collectAll<T>(repo: SqliteDraftRepository<T>, limit: number): { entries: unknown[]; pages: number } {
  const entries: unknown[] = [];
  let after: string | undefined;
  let pages = 0;
  for (;;) {
    const page = repo.list(after === undefined ? { limit } : { after, limit });
    if (!page.ok) throw new Error('list failed');
    pages += 1;
    expect(page.value.entries.length).toBeLessThanOrEqual(limit);
    entries.push(...page.value.entries);
    if (page.value.next === null) return { entries, pages };
    after = page.value.next;
  }
}

describe('SqliteDraftRepository save and get', () => {
  it('stores a draft with the clock time, reads it back validated and replaces it', () => {
    const { repo, ids, clock } = setup(PLAN);
    const id = ids.next('DraftId');
    expect(repo.save({ id, name: 'Nightly', data: { tables: ['a'] } })).toEqual({ ok: true, value: undefined });
    clock.advance(500);
    repo.save({ id, name: null, data: { tables: ['a', 'b'] } });

    expect(repo.get(id)).toEqual({
      ok: true,
      value: { status: 'valid', id, name: null, data: { tables: ['a', 'b'] }, updatedAt: '2027-01-01T00:00:00.500Z' },
    });
  });

  it('returns undefined for a missing draft and deletes only what exists', () => {
    const { repo, ids } = setup(PLAN);
    const id = ids.next('DraftId');
    repo.save({ id, name: null, data: { tables: [] } });

    expect(repo.get(ids.next('DraftId'))).toEqual({ ok: true, value: undefined });
    expect(repo.delete(id)).toEqual({ ok: true, value: true });
    expect(repo.delete(id)).toEqual({ ok: true, value: false });
    expect(repo.get(id)).toEqual({ ok: true, value: undefined });
  });

  it('rejects data that does not match the schema, cannot be JSON, or an id that is not a draft id', () => {
    const { repo: strict, ids } = setup(PLAN);
    const { repo: loose } = setup(z.unknown());
    const id = ids.next('DraftId');

    expect(strict.save({ id, name: null, data: { tables: [1] } as unknown as Plan })).toEqual({
      ok: false,
      error: { code: 'invalid_data' },
    });
    expect(loose.save({ id, name: null, data: { big: 1n } })).toEqual({ ok: false, error: { code: 'invalid_data' } });
    expect(loose.save({ id, name: null, data: () => 1 })).toEqual({ ok: false, error: { code: 'invalid_data' } });
    expect(strict.save({ id: 'not-a-uuid' as DraftId, name: null, data: { tables: [] } })).toEqual({
      ok: false,
      error: { code: 'invalid_data' },
    });
    expect(strict.get(id)).toEqual({ ok: true, value: undefined });
  });

  it.each([
    ['invalid JSON', "'{not json'", 'invalid_json'],
    ['JSON that does not match the schema', `'{"tables":[1]}'`, 'invalid_data'],
    ['data stored as a blob', "x'7b7d'", 'invalid_row'],
  ])('marks a draft with %s as damaged instead of dropping it', (_case, dataSql, reason) => {
    const { repo, db, ids } = setup(PLAN);
    const id = ids.next('DraftId');
    db.exec(`INSERT INTO drafts VALUES ('${id}', NULL, ${dataSql}, '2027-01-01T00:00:00.000Z')`);

    expect(repo.get(id)).toEqual({ ok: true, value: { status: 'damaged', key: id, reason } });
  });

  it('marks a row whose id is not a draft id as damaged', () => {
    const { repo, db } = setup(PLAN);
    db.exec(`INSERT INTO drafts VALUES ('legacy', NULL, '{"tables":[]}', '2027-01-01T00:00:00.000Z')`);

    expect(repo.get('legacy' as DraftId)).toEqual({
      ok: true,
      value: { status: 'damaged', key: 'legacy', reason: 'invalid_row' },
    });
  });

  it('reports a failure of the store with its code', () => {
    const { repo, db, ids } = setup(PLAN);
    db.close();
    connections.splice(0);

    expect(repo.get(ids.next('DraftId'))).toEqual({ ok: false, error: { code: 'storage_failed' } });
    expect(repo.save({ id: ids.next('DraftId'), name: null, data: { tables: [] } })).toMatchObject({ ok: false });
    expect(repo.delete(ids.next('DraftId'))).toMatchObject({ ok: false });
    expect(repo.list({ limit: 1 })).toMatchObject({ ok: false });
  });
});

describe('SqliteDraftRepository list', () => {
  it('walks every draft exactly once across pages, damaged ones included, in creation order', () => {
    const { repo, db, ids } = setup(PLAN);
    const saved: string[] = [];
    for (let index = 0; index < 25; index += 1) {
      const id = ids.next('DraftId');
      saved.push(id);
      repo.save({ id, name: null, data: { tables: [String(index)] } });
      // Filas dañadas mezcladas, también con id NULL y BLOB, que SQLite admite en una clave primaria de texto.
      if (index === 3) db.exec(`INSERT INTO drafts VALUES (NULL, NULL, '{}', 'x')`);
      if (index === 9) db.exec(`INSERT INTO drafts VALUES (x'01', NULL, '{}', 'x')`);
    }
    const { entries, pages } = collectAll(repo, 4);

    expect(entries).toHaveLength(27);
    expect(pages).toBe(7);
    expect(entries.filter((entry) => (entry as { status: string }).status === 'damaged')).toEqual([
      { status: 'damaged', key: '', reason: 'invalid_row' },
      { status: 'damaged', key: '', reason: 'invalid_row' },
    ]);
    const validIds = entries.flatMap((entry) => ('id' in (entry as object) ? [(entry as { id: string }).id] : []));
    expect(validIds).toEqual(saved);
  });

  it('returns an empty first page with no cursor for an empty table', () => {
    expect(setup(PLAN).repo.list({ limit: 10 })).toEqual({ ok: true, value: { entries: [], next: null } });
  });

  it.each([
    ['a limit of 0', { limit: 0 }],
    ['a limit over the maximum', { limit: MAX_DRAFT_PAGE + 1 }],
    ['a fractional limit', { limit: 1.5 }],
    ['a cursor that it did not issue', { after: 'abc', limit: 1 }],
    ['a negative cursor', { after: '-1', limit: 1 }],
    ['a cursor with leading zeros', { after: '01', limit: 1 }],
  ])('rejects %s', (_case, request) => {
    expect(setup(PLAN).repo.list(request)).toEqual({ ok: false, error: { code: 'invalid_data' } });
  });

  it('does work proportional to the drafts when walking all pages (scale test, N and 10·N)', () => {
    const measurement = assertScale({
      size: MIN_SCALE_SIZE,
      growth: 'linear',
      run: (n, counter) => {
        const counted = z.unknown().refine(() => {
          counter.tick();
          return true;
        });
        const { repo, db, ids } = setup(counted);
        const insert = db.prepare(`INSERT INTO drafts VALUES (?, NULL, '{}', '2027-01-01T00:00:00.000Z')`);
        db.transaction(() => {
          for (let index = 0; index < n; index += 1) insert.run(ids.next('DraftId'));
        })();
        collectAll(repo, MAX_DRAFT_PAGE);
        return undefined;
      },
    });

    expect(measurement.ratio).toBeLessThanOrEqual(measurement.limit);
  });
});
