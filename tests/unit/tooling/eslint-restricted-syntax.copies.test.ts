// no-restricted-syntax sobre las formas generales de la copia acumulativa (015 T036a (a), FR-045): el valor que
// reemplaza al acumulado (asignación, retorno de reduce, `update` o `set` de una señal) es una copia de todo lo
// anterior, también a través de un ternario o un cast, en un bucle, un callback de iteración o un manejador de
// eventos; y sacar o meter por adelante del arreglo en ese código. Cada patrón tiene su versión legítima al lado.
import { join } from 'node:path';

import { ESLint } from 'eslint';
import tseslint from 'typescript-eslint';
import { describe, expect, it } from 'vitest';

import { REPO_ROOT } from './fixture-tree.ts';

const eslint = new ESLint({ cwd: REPO_ROOT, overrideConfig: [tseslint.configs.disableTypeChecked] });
const FILE = 'src/backend/application/efficiency.ts';
const SPREAD = /^Spread o concat acumulativo/u;
const SHIFT = /^shift\(\) en un bucle/u;

async function restrictedMessages(code: string): Promise<string[]> {
  const [result] = await eslint.lintText(`${code}\n`, { filePath: join(REPO_ROOT, FILE) });
  const messages = result?.messages ?? [];
  expect(messages.filter((message) => message.fatal === true)).toEqual([]);
  return messages.filter((message) => message.ruleId === 'no-restricted-syntax').map((message) => message.message);
}

describe('T036a (a): an accumulated copy, in any of its shapes', () => {
  it.each([
    ['a ternary under a cast in reduce', 'xs.reduce((acc, x) => (x.ok ? [...acc, x] : acc) as T[], []);'],
    ['a logical fallback in a loop', 'for (const x of xs) { a = (x.skip && a) || [...a, x]; }'],
    ['a concat in a ternary in a loop', 'for (const x of xs) { a = x.ok ? a.concat(x) : a; }'],
    ['a Set rebuilt in reduce', 'xs.reduce((s, x) => new Set([...s, x]), new Set());'],
    ['Object.assign onto a fresh object in a loop', 'for (const x of xs) { o = Object.assign({}, o, x); }'],
    ['a signal update with a return', 'for (const r of rows) { items.update((l) => { return [...l, r]; }); }'],
    ['an addEventListener handler', "el.addEventListener('row', (e) => { rows = [...rows, e]; });"],
    ['a subscribe handler', 'rows$.subscribe((r) => { this.rows = [...this.rows, r]; });'],
  ])('rejects %s', async (_case, code) => {
    expect(await restrictedMessages(code)).toEqual([expect.stringMatching(SPREAD)]);
  });

  it('reports a copy with two spreads once', async () => {
    expect(await restrictedMessages('for (const x of xs) { a = [...a, ...x]; }')).toHaveLength(1);
  });

  it.each([
    ['Object.assign onto the accumulator', 'xs.reduce((acc, x) => Object.assign(acc, { [x.id]: x }), {});'],
    ['a Map.set with a copied value', 'for (const x of xs) { cache.set(x.id, [...x.tags]); }'],
    ['a signal update outside any loop', 'items.update((list) => [...list, row]);'],
    ['a signal set outside any loop', 'items.set([...items(), row]);'],
    ['a handler that pushes', "stream.on('data', (row) => { rows.push(row); });"],
    ['a spread argument of a call in the value', 'for (const x of xs) { total = Math.max(...x.values); }'],
    ['a fresh Set of the item', 'for (const x of xs) { const s = new Set([...x.tags]); use(s); }'],
  ])('allows %s', async (_case, code) => {
    expect(await restrictedMessages(code)).toEqual([]);
  });
});

describe('T036a (a): moving the whole array from its front', () => {
  it.each([
    ['unshift with several values', 'for (const x of xs) { out.unshift(...x); }'],
    ['splice inserting at the front', 'for (const x of xs) { out.splice(0, 0, x); }'],
    ['shift in a stream handler', "stream.on('data', () => { use(queue.shift()); });"],
  ])('rejects %s', async (_case, code) => {
    expect(await restrictedMessages(code)).toEqual([expect.stringMatching(SHIFT)]);
  });

  it.each([
    ['unshift outside a loop', 'out.unshift(first);'],
    ['splice in the middle', 'for (const i of positions) { out.splice(i, 1); }'],
    ['splice(0) that empties the array', 'for (const root of created.splice(0)) { remove(root); }'],
  ])('allows %s', async (_case, code) => {
    expect(await restrictedMessages(code)).toEqual([]);
  });
});

describe('T036a (a): only an object that can grow is an accumulated copy', () => {
  it.each([
    ['two spreads in a loop', 'for (const x of xs) { o = { ...o, ...x }; }'],
    ['a computed key in a subscribe handler', 'rows$.subscribe((r) => { this.byId = { ...this.byId, [r.id]: r }; });'],
    ['a computed key in a signal update', 'for (const r of rows) { map.update((m) => ({ ...m, [r.id]: r })); }'],
  ])('rejects %s', async (_case, code) => {
    expect(await restrictedMessages(code)).toEqual([expect.stringMatching(SPREAD)]);
  });

  it.each([
    // El idioma de Angular: el estado se reemplaza con las mismas claves, O(campos) y no O(n).
    ['a signal update with fixed keys', 'data$.subscribe((d) => this.state.update((s) => ({ ...s, data: d })));'],
    ['fixed keys in a loop', 'for (const x of xs) { state = { ...state, last: x, count: state.count + 1 }; }'],
    ['fixed keys returned by reduce', 'xs.reduce((acc, x) => ({ ...acc, total: acc.total + x }), { total: 0 });'],
  ])('allows %s', async (_case, code) => {
    expect(await restrictedMessages(code)).toEqual([]);
  });
});

describe('T036a (a): the return of a callback is its own return', () => {
  it.each([
    [
      'a return inside an if of the reducer',
      'xs.reduce((acc, x) => { if (x.ok) { return [...acc, x]; } return acc; }, []);',
    ],
    [
      'a reduce nested in the callback of another reduce',
      'xs.reduce((acc, x) => { acc.push(x.ys.reduce((a, y) => { return [...a, y]; }, [])); return acc; }, []);',
    ],
  ])('rejects %s', async (_case, code) => {
    expect(await restrictedMessages(code)).toEqual([expect.stringMatching(SPREAD)]);
  });

  it.each([
    [
      'a nested map that returns a copy of each item',
      'xs.reduce((acc, g) => { acc.push(g.items.map((i) => { return [...i, g.id]; })); return acc; }, []);',
    ],
    [
      'a helper declared in the updater',
      'for (const r of rows) { items.update((l) => { function tag(t) { return [...t, r]; } l.push(tag(r.tags)); return l; }); }',
    ],
  ])('allows %s', async (_case, code) => {
    expect(await restrictedMessages(code)).toEqual([]);
  });
});

describe('T036a (a): a stream method runs once per chunk', () => {
  it.each([
    [
      'transform in the options of a Transform',
      'new Transform({ transform(c, e, cb) { rows = [...rows, c]; cb(); } });',
    ],
    [
      'write as an arrow of a stream.Writable',
      'new stream.Writable({ write: (c, e, cb) => { all = all.concat(c); cb(); } });',
    ],
    [
      '_write of a class that extends Writable',
      'class Sink extends Writable { _write(c, e, cb) { this.rows = [...this.rows, c]; cb(); } }',
    ],
    [
      '_transform of a class expression',
      'const T = class extends Transform { _transform(c) { this.seen = new Set([...this.seen, c]); } };',
    ],
    ['write of a WritableStream', 'new WritableStream({ write(c) { rows = [...rows, c]; } });'],
  ])('rejects a copy in %s', async (_case, code) => {
    expect(await restrictedMessages(code)).toEqual([expect.stringMatching(SPREAD)]);
  });

  it('rejects shift() in _read of a Readable', async () => {
    const code = 'class Src extends Readable { _read() { this.push(this.queue.shift()); } }';

    expect(await restrictedMessages(code)).toEqual([expect.stringMatching(SHIFT)]);
  });

  it.each([
    [
      'flush, which runs once',
      'new Transform({ transform(c, e, cb) { cb(null, c); }, flush(cb) { out = [...out, 1]; cb(); } });',
    ],
    [
      'final of a Writable subclass',
      'class Sink extends Writable { _final(cb) { this.rows = [...this.rows, 0]; cb(); } }',
    ],
    ['write of a class that is not a stream', 'class Config { write(x) { this.keys = [...this.keys, x]; } }'],
    ['read of a plain object', 'export const repo = { read() { cache = [...cache, 1]; return cache; } };'],
  ])('allows %s', async (_case, code) => {
    expect(await restrictedMessages(code)).toEqual([]);
  });
});

describe('T036a (a): methods that copy the whole collection', () => {
  it.each([
    ['toSorted in a loop', 'for (const x of xs) { list = list.toSorted(byId); }'],
    ['toReversed in reduce', 'xs.reduce((acc) => acc.toReversed(), []);'],
    ['a Set copied and extended in a loop', 'for (const x of xs) { seen = new Set(seen).add(x); }'],
  ])('rejects %s', async (_case, code) => {
    expect(await restrictedMessages(code)).toEqual([expect.stringMatching(SPREAD)]);
  });

  it.each([
    ['a fresh Map with one entry per item', 'for (const x of xs) { last = new Map().set(x.id, x); }'],
    ['with() of a Temporal date', 'for (const d of days) { date = date.with({ day: d }); }'],
    [
      'with() of a Temporal date and its options',
      "for (const d of days) { date = date.with({ day: d }, { overflow: 'reject' }); }",
    ],
  ])('allows %s', async (_case, code) => {
    expect(await restrictedMessages(code)).toEqual([]);
  });
});

describe('T036a (a): a property of an object with spread is also the accumulated value', () => {
  it.each([
    [
      'a spread array in a property in a loop',
      'for (const x of xs) { state = { ...state, items: [...state.items, x] }; }',
    ],
    [
      'a spread array in a property of a signal update in a subscribe handler',
      'rows$.subscribe((r) => this.state.update((s) => ({ ...s, rows: [...s.rows, r] })));',
    ],
    [
      'a concat in a property returned by reduce',
      'xs.reduce((acc, x) => ({ ...acc, list: acc.list.concat(x) }), { list: [] });',
    ],
  ])('rejects %s once', async (_case, code) => {
    expect(await restrictedMessages(code)).toEqual([expect.stringMatching(SPREAD)]);
  });

  it.each([
    ['a plain value in a property', 'data$.subscribe((d) => this.state.update((s) => ({ ...s, data: d })));'],
    // Copiar la fila elegida es O(campos) por vuelta, no copia lo acumulado.
    ['a fixed-keys copy in a property', 'for (const row of rows) { state = { ...state, selected: { ...row } }; }'],
  ])('allows %s', async (_case, code) => {
    expect(await restrictedMessages(code)).toEqual([]);
  });
});
