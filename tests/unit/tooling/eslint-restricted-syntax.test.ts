// no-restricted-syntax de la configuración real (015 FR-005 y T036a (a)): identificadores fuera de ASCII, spread o
// concat acumulativos y shift() en un bucle. Cada patrón prohibido tiene su versión legítima al lado, que tiene que
// pasar, porque una regla que marca lo correcto termina apagada.
import { join } from 'node:path';

import { ESLint } from 'eslint';
import tseslint from 'typescript-eslint';
import { describe, expect, it } from 'vitest';

import { REPO_ROOT } from './fixture-tree.ts';

const eslint = new ESLint({ cwd: REPO_ROOT, overrideConfig: [tseslint.configs.disableTypeChecked] });
const FILE = 'src/backend/application/efficiency.ts';
const RULE = 'no-restricted-syntax';

async function restrictedMessages(code: string, file = FILE): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath: join(REPO_ROOT, file) });
  const messages = result?.messages ?? [];
  expect(messages.filter((message) => message.fatal === true)).toEqual([]);
  return messages.filter((message) => message.ruleId === RULE).map((message) => message.message);
}

describe('FR-005: identifiers in ASCII', () => {
  it.each([
    ['a variable', 'export const año = 1;\n'],
    ['a function', 'export function contraseña() { return 1; }\n'],
    ['a parameter', 'export function f(número) { return número; }\n'],
    ['a property', 'export const o = { tamaño: 1 };\n'],
    ['a member access', 'export const f = (o) => o.tamaño;\n'],
    ['a private field', 'export class A { #señal = 1; get s() { return this.#señal; } }\n'],
    ['a type', 'export type Configuración = { a: number };\n'],
    ['an interface', 'export interface Opción { a: number }\n'],
  ])('rejects a non-ASCII name in %s', async (_case, code) => {
    expect(await restrictedMessages(code)).toContain('Los identificadores van en inglés y en ASCII (015 FR-005).');
  });

  it('leaves comments, strings and quoted keys free', async () => {
    const code = "// año, señal y contraseña en un comentario\nexport const o = { 'tamaño': 'niño' };\n";

    expect(await restrictedMessages(code)).toEqual([]);
  });

  it('applies to JavaScript and to tests too', async () => {
    expect(await restrictedMessages('export const año = 1;\n', 'scripts/a.mjs')).toHaveLength(1);
    expect(await restrictedMessages('export const año = 1;\n', 'tests/unit/a.test.ts')).toHaveLength(1);
  });
});

const SPREAD = /^Spread o concat acumulativo/u;
const SHIFT = /^shift\(\) en un bucle/u;

describe('T036a (a): accumulative copies in a loop or in reduce', () => {
  it.each([
    ['array spread in for-of', 'let a = []; for (const x of xs) { a = [...a, x]; }'],
    ['object spread in for', 'let o = {}; for (let i = 0; i < n; i++) { o = { ...o, [i]: i }; }'],
    ['array spread in while', 'let a = []; while (a.length < n) { a = [...a, 1]; }'],
    ['array spread in do-while', 'let a = []; do { a = [...a, 1]; } while (a.length < n);'],
    ['object spread in for-in', 'let o = {}; for (const k in src) { o = { ...o, [k]: 1 }; }'],
    ['a member target', 'for (const x of xs) { state.items = [...state.items, x]; }'],
    ['spread under a TypeScript cast', 'let a = []; for (const x of xs) { a = [...a, x] as number[]; }'],
    ['concat reassigned in a loop', 'let a = []; for (const x of xs) { a = a.concat(x); }'],
    ['spread in a forEach callback', 'let a = []; xs.forEach((x) => { a = [...a, x]; });'],
    ['spread in a map callback', 'let a = []; xs.map(function (x) { a = [...a, x]; return x; });'],
    ['array spread returned by a reduce arrow', 'xs.reduce((acc, x) => [...acc, x], []);'],
    ['object spread returned by a reduce arrow', 'xs.reduce((acc, x) => ({ ...acc, [x.id]: x }), {});'],
    ['spread returned with return', 'xs.reduce((acc, x) => { return [...acc, x]; }, []);'],
    ['spread with satisfies', 'xs.reduce((acc, x) => ({ ...acc, [x]: 1 }) satisfies Record<string, number>, {});'],
    ['concat returned by reduce', 'xs.reduce((acc, x) => acc.concat(x), []);'],
    ['concat returned by reduceRight', 'xs.reduceRight(function (acc, x) { return acc.concat([x]); }, []);'],
  ])('rejects %s', async (_case, code) => {
    expect(await restrictedMessages(`${code}\n`)).toEqual([expect.stringMatching(SPREAD)]);
  });

  it.each([
    ['a spread outside any loop', 'export const all = [...first, ...second];\nexport const o = { ...a, b: 1 };'],
    ['a new array per iteration in a const', 'for (const row of rows) { const copy = [...row, 1]; out.push(copy); }'],
    ['a new object per item in map', 'export const r = rows.map((row) => ({ ...row, extra: 1 }));'],
    ['a spread pushed in a loop', 'for (const row of rows) { out.push({ ...row }); }'],
    ['spread arguments in a loop', 'for (const row of rows) { out.push(...row); }'],
    ['a mutating reducer', 'xs.reduce((acc, x) => { acc.push([...x]); return acc; }, []);'],
    ['a Map in reduce', 'xs.reduce((acc, x) => acc.set(x.id, { ...x }), new Map());'],
    ['concat outside a loop', 'export const all = first.concat(second);'],
    ['concat into a const in a loop', 'for (const row of rows) { const pair = row.concat([1]); out.push(pair); }'],
    ['the spread in the initializer of a for', 'for (let a = [...xs], i = 0; i < a.length; i++) { use(a[i]); }'],
  ])('allows %s', async (_case, code) => {
    expect(await restrictedMessages(`${code}\n`)).toEqual([]);
  });
});

describe('T036a (a): shift() in a loop', () => {
  it.each([
    ['while', 'while (queue.length > 0) { use(queue.shift()); }'],
    ['the test of a while', 'let x; while ((x = queue.shift()) !== undefined) { use(x); }'],
    ['do-while', 'do { use(queue.shift()); } while (queue.length > 0);'],
    ['for', 'for (let i = 0; i < n; i++) { use(queue.shift()); }'],
    ['for-of', 'for (const x of xs) { use(queue.shift()); }'],
    ['for-in', 'for (const k in o) { use(queue.shift()); }'],
    ['forEach', 'xs.forEach(() => { use(queue.shift()); });'],
    ['map', 'xs.map(() => queue.shift());'],
    ['reduce', 'xs.reduce((acc) => acc + queue.shift(), 0);'],
    ['optional chaining', 'for (const x of xs) { use(queue?.shift()); }'],
  ])('rejects shift() in %s', async (_case, code) => {
    expect(await restrictedMessages(`${code}\n`)).toEqual([expect.stringMatching(SHIFT)]);
  });

  it.each([
    ['outside a loop', 'export const first = queue.shift();'],
    ['an own shift with arguments', 'for (const x of xs) { buffer.shift(x.length); }'],
    ['an index walking the array', 'for (let head = 0; head < queue.length; head++) { use(queue[head]); }'],
  ])('allows shift %s', async (_case, code) => {
    expect(await restrictedMessages(`${code}\n`)).toEqual([]);
  });
});
