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
