// Segunda ronda adversarial del Repository de borradores (001 T042, §14, FR-017): datos profundos guardados a mano,
// el cursor nuevo por `rowid` en sus límites y con `rowid` reutilizado, y el costo de una página con N y 10·N filas.
import { afterEach, describe, expect, it } from 'vitest';
import { z } from 'zod';

import type { DraftId } from '@domain/value-objects/Identifier';
import { FOUNDATION_MIGRATIONS } from '@infrastructure/app-db/migrations/foundation';
import { openAppDb } from '@infrastructure/app-db/openAppDb';
import { MAX_DRAFT_PAGE, SqliteDraftRepository } from '@infrastructure/app-db/SqliteDraftRepository';

import { FakeClock } from '../../../support/clock.ts';
import { SequentialIdGenerator } from '../../../support/ids.ts';
import { MIN_SCALE_SIZE } from '../../../support/scale.ts';
import { removeTempDirs, tempDbPath } from './app-db-fixtures.ts';

const T0 = Date.UTC(2027, 0, 1);
const STAMP = '2027-01-01T00:00:00.000Z';
// Anidamiento que agota la pila de un esquema recursivo (z.lazy) al validar.
const DEEP_NESTING = 100_000;
const SMALL_PAGE = 2;

type Tree = { readonly children: readonly Tree[] };
const TREE: z.ZodType<Tree> = z.lazy(() => z.object({ children: z.array(TREE) }));

const connections: { close: () => void }[] = [];

afterEach(() => {
  for (const connection of connections.splice(0)) connection.close();
  removeTempDirs();
});

/** Repository sobre una App DB nueva. */
function setup<T>(schema: z.ZodType<T>) {
  const opened = openAppDb({ path: tempDbPath(), migrations: FOUNDATION_MIGRATIONS });
  if (!opened.ok) throw new Error('setup failed');
  const db = opened.value.connection;
  connections.push(db);
  return {
    repo: new SqliteDraftRepository(db, { clock: new FakeClock(T0), schema }),
    db,
    ids: new SequentialIdGenerator(),
  };
}

/** JSON de un árbol de `depth` niveles, armado como texto para no pasar por la pila. */
function deepTreeText(depth: number): string {
  return '{"children":['.repeat(depth) + '{"children":[]}' + ']}'.repeat(depth);
}

describe('a stored row whose data is too deep for the schema', () => {
  it('is reported as damaged by get, not as a storage failure', () => {
    const { repo, db, ids } = setup(TREE);
    const id = ids.next('DraftId');
    db.prepare('INSERT INTO drafts VALUES (?, NULL, ?, ?)').run(id, deepTreeText(DEEP_NESTING), STAMP);

    // Esperado: FR-017, el registro se devuelve marcado como dañado; obtenido: la pila agotada sale como storage_failed.
    expect(repo.get(id)).toEqual({ ok: true, value: { status: 'damaged', key: id, reason: 'invalid_data' } });
  });

  it('does not stop list from returning the other drafts of the page', () => {
    const { repo, db, ids } = setup(TREE);
    const insert = db.prepare('INSERT INTO drafts VALUES (?, NULL, ?, ?)');
    insert.run(ids.next('DraftId'), '{"children":[]}', STAMP);
    insert.run(ids.next('DraftId'), deepTreeText(DEEP_NESTING), STAMP);
    insert.run(ids.next('DraftId'), '{"children":[]}', STAMP);
    const page = repo.list({ limit: 10 });

    // Esperado: tres entradas, la del medio dañada; obtenido: la página entera falla y nadie puede pasar de esa fila.
    expect(page.ok && page.value.entries.map((entry) => entry.status)).toEqual(['valid', 'damaged', 'valid']);
  });
});

describe('saving data too deep for the schema', () => {
  it('answers invalid_data without throwing', () => {
    const { repo, ids } = setup(TREE);
    let tree: Tree = { children: [] };
    for (let depth = 0; depth < DEEP_NESTING; depth += 1) tree = { children: [tree] };

    expect(repo.save({ id: ids.next('DraftId'), name: null, data: tree })).toEqual({
      ok: false,
      error: { code: 'invalid_data' },
    });
  });
});

describe('the rowid cursor', () => {
  it.each([
    ['the smallest cursor', '0'],
    ['the largest cursor', '18446744073709551615'],
  ])('accepts %s', (_case, after) => {
    expect(setup(z.unknown()).repo.list({ after, limit: 1 }).ok).toBe(true);
  });

  it.each([
    ['one past the largest', '18446744073709551616'],
    ['21 digits', '100000000000000000000'],
    ['full-width digits', '\uff11'],
    ['a trailing newline', '1\n'],
    ['a leading plus', '+1'],
    ['an exponent', '1e3'],
    ['the empty text', ''],
  ])('rejects %s', (_case, after) => {
    expect(setup(z.unknown()).repo.list({ after, limit: 1 })).toEqual({ ok: false, error: { code: 'invalid_data' } });
  });

  it('pages the extreme rowids of SQLite in order', () => {
    const { repo, db, ids } = setup(z.unknown());
    const insert = db.prepare('INSERT INTO drafts (rowid, id, name, data, updated_at) VALUES (?, ?, NULL, ?, ?)');
    const first = ids.next('DraftId');
    const last = ids.next('DraftId');
    insert.run(-(2n ** 63n), first, '1', STAMP);
    insert.run(2n ** 63n - 1n, last, '2', STAMP);
    const one = repo.list({ limit: 1 });
    const two = one.ok && one.value.next !== null ? repo.list({ after: one.value.next, limit: 1 }) : undefined;
    const three =
      two?.ok === true && two.value.next !== null ? repo.list({ after: two.value.next, limit: 1 }) : undefined;

    expect(one.ok && one.value.entries.map((entry) => entry.status === 'valid' && entry.id)).toEqual([first]);
    expect(two?.ok === true && two.value.entries.map((entry) => entry.status === 'valid' && entry.id)).toEqual([last]);
    expect(three).toEqual({ ok: true, value: { entries: [], next: null } });
  });

  it('walks every draft that existed at the start and was not deleted, once, while drafts are deleted and created', () => {
    const { repo, ids } = setup(z.unknown());
    const [a, b, d, e] = [ids.next('DraftId'), ids.next('DraftId'), ids.next('DraftId'), ids.next('DraftId')];
    for (const id of [a, b, d, e]) repo.save({ id, name: null, data: 1 });
    const seen: DraftId[] = [];
    const created: DraftId[] = [];
    let page = repo.list({ limit: SMALL_PAGE });
    for (let round = 0; page.ok; round += 1) {
      for (const entry of page.value.entries) if (entry.status === 'valid') seen.push(entry.id);
      if (page.value.next === null) break;
      // Entre páginas: se borra uno ya leído y el último (así el nuevo puede reutilizar su rowid), y se crea otro.
      if (round === 0) {
        repo.delete(b);
        repo.delete(e);
        const c = ids.next('DraftId');
        created.push(c);
        repo.save({ id: c, name: null, data: 2 });
      }
      page = repo.list({ after: page.value.next, limit: SMALL_PAGE });
    }

    // Contrato del puerto: una sola vez cada borrador que existía al empezar y no se borró (A y D), ninguno repetido,
    // y nada fuera de lo que existió; C, creado durante el recorrido, puede aparecer o no.
    expect(page.ok).toBe(true);
    expect(new Set(seen).size).toBe(seen.length);
    expect(seen).toEqual(expect.arrayContaining([a, d]));
    expect(seen.every((id) => [a, b, d, e, ...created].includes(id))).toBe(true);
  });
});

describe('list scale', () => {
  it.each([MIN_SCALE_SIZE, 10 * MIN_SCALE_SIZE])('validates exactly limit rows for a middle page of %i drafts', (n) => {
    // Doble instrumentado: el esquema cuenta cada fila que valida. Una página del medio no depende de n.
    let validated = 0;
    const counted = z.unknown().refine(() => {
      validated += 1;
      return true;
    });
    const { repo, db, ids } = setup(counted);
    const insert = db.prepare(`INSERT INTO drafts VALUES (?, NULL, '{}', ?)`);
    db.transaction(() => {
      for (let index = 0; index < n; index += 1) insert.run(ids.next('DraftId'), STAMP);
    })();
    const middle = String(2n ** 63n + BigInt(Math.floor(n / 2)));
    const page = repo.list({ after: middle, limit: MAX_DRAFT_PAGE });

    expect(page.ok && page.value.entries.length).toBe(MAX_DRAFT_PAGE);
    expect(validated).toBe(MAX_DRAFT_PAGE);
  });

  it('plans a page as a rowid range search, not a table scan', () => {
    const { db } = setup(z.unknown());
    const plan = db
      .prepare(
        'EXPLAIN QUERY PLAN SELECT rowid AS cursor, id, name, data, updated_at FROM drafts WHERE rowid > ? ORDER BY rowid LIMIT ?',
      )
      .all(0, 1)
      .map((row) => (typeof row === 'object' && row !== null && 'detail' in row ? String(row.detail) : ''));

    expect(plan.join('\n')).toMatch(/SEARCH drafts USING INTEGER PRIMARY KEY \(rowid>\?\)/u);
  });
});
