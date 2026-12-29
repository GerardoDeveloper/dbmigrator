// check:docs sobre el contrato que no se ve en la firma (011 T010, 015 T008): el error de una función async, el
// contrato heredado con {@inheritDoc}, las etiquetas sueltas que no reemplazan la documentación, los métodos
// abstractos y las funciones envueltas en un `as` o un `satisfies`. Corre la configuración real, como check:docs.
import { join } from 'node:path';

import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

import { REPO_ROOT } from './fixture-tree.ts';

const eslint = new ESLint({
  cwd: REPO_ROOT,
  overrideConfigFile: join(REPO_ROOT, 'eslint.docs.config.js'),
  allowInlineConfig: false,
});
const FILE = 'src/backend/application/contract-docs.ts';
const CLASS_DOC = '/** Lee lotes. */\n';
const READ_DOC = '/**\n * Lee.\n *\n * @param limit - Filas.\n */\n';

async function docRules(code: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath: join(REPO_ROOT, FILE) });
  return (result?.messages ?? []).map((message) => message.ruleId ?? 'fatal');
}

const asyncRead = (body: string): string =>
  `${READ_DOC}export async function read(limit: number): Promise<number> {\n${body}\n  return limit;\n}\n`;

describe('check:docs asks for @throws on what an async function rejects with', () => {
  it.each([
    ['a throw caught by its own try', "  try { if (limit < 0) { throw new RangeError('x'); } } catch { return 0; }"],
    ['a throw inside a callback it does not await', "  [limit].forEach(() => { throw new Error('x'); });"],
    ['a throw inside a nested class', "  class Inner { m(): void { throw new Error('x'); } }\n  void Inner;"],
    ['no throw at all', '  await Promise.resolve();'],
  ])('does not ask for it with %s', async (_case, body) => {
    expect(await docRules(asyncRead(body))).not.toContain('jsdoc/require-throws');
  });

  it.each([
    [
      'a rethrow in catch',
      "  try { await Promise.resolve(); } catch (error) { throw new Error('x', { cause: error }); }",
    ],
    ['a throw in a finally', "  try { await Promise.resolve(); } finally { if (limit < 0) { throw new Error('x'); } }"],
    ['a throw in a loop', "  for (let i = 0; i < limit; i++) { if (i > 9) { throw new RangeError('x'); } }"],
  ])('asks for it with %s', async (_case, body) => {
    expect(await docRules(asyncRead(body))).toContain('jsdoc/require-throws');
  });

  it('asks for it on a named async arrow and on an async method', async () => {
    const arrow = `${READ_DOC}export const read = async (limit: number): Promise<void> => {\n  if (limit < 0) { throw new RangeError('x'); }\n  await Promise.resolve();\n};\n`;
    const method = `${CLASS_DOC}export class R {\n  /**\n   * Lee.\n   */\n  async read(): Promise<void> {\n    throw new Error('x');\n  }\n}\n`;

    expect(await docRules(arrow)).toEqual(['jsdoc/require-throws']);
    expect(await docRules(method)).toEqual(['jsdoc/require-throws']);
  });

  it('accepts the documented error, typed as the standard writes it', async () => {
    const code =
      '/**\n * Lee.\n *\n * @param limit - Filas.\n * @returns Las filas.\n * @throws {RangeError} Si `limit` es negativo.\n */\n' +
      "export async function read(limit: number): Promise<number> {\n  if (limit < 0) { throw new RangeError('x'); }\n  return limit;\n}\n";

    expect(await docRules(code)).toEqual([]);
  });

  it('still asks for @throws on a synchronous function, as the plugin does', async () => {
    const code = `${READ_DOC}export function read(limit: number): void {\n  if (limit < 0) { throw new RangeError('x'); }\n}\n`;

    expect(await docRules(code)).toEqual(['jsdoc/require-throws']);
  });
});

describe('check:docs and inherited contracts', () => {
  const port =
    '/** Puerto. */\nexport interface Source {\n  /**\n   * Lee.\n   *\n   * @param limit - Filas.\n   * @returns Las filas.\n   */\n  read(limit: number): number;\n}\n';

  it('accepts {@inheritDoc} on an implementation that throws', async () => {
    const code = `${port}${CLASS_DOC}export class S implements Source {\n  /** {@inheritDoc Source.read} */\n  read(limit: number): number {\n    if (limit < 0) { throw new RangeError('x'); }\n    return limit;\n  }\n}\n`;

    expect(await docRules(code)).toEqual([]);
  });

  it.each([
    ['@override', '/** @override */'],
    ['@implements', '/**\n   * Lee.\n   *\n   * @implements Source\n   */'],
  ])('does not take a lone %s on a method as its whole contract', async (_case, doc) => {
    const code = `${port}${CLASS_DOC}export class S implements Source {\n  ${doc}\n  override read(limit: number): number { return limit; }\n}\n`;

    expect(await docRules(code)).toContain('jsdoc/require-param');
  });
});

describe('check:docs on abstract methods and wrapped functions', () => {
  // Sin cuerpo, el plugin no sabe si devuelve algo: pide los @param pero no el @returns.
  it('checks the parameters of a documented abstract method', async () => {
    const code = `${CLASS_DOC}export abstract class Base {\n  /**\n   * Lee.\n   */\n  abstract read(limit: number): number;\n}\n`;

    expect(await docRules(code)).toEqual(['jsdoc/require-param']);
  });

  it('accepts a fully documented abstract method', async () => {
    const code = `${CLASS_DOC}export abstract class Base {\n  /**\n   * Lee.\n   *\n   * @param limit - Filas.\n   * @returns Las filas.\n   */\n  abstract read(limit: number): number;\n}\n`;

    expect(await docRules(code)).toEqual([]);
  });

  it.each([
    [
      'a class field',
      `${CLASS_DOC}export class A {\n  readonly f = ((x: number): number => x) satisfies (x: number) => number;\n}\n`,
    ],
    ['an object property', 'export const o = { f: ((x: number): number => x) as (x: number) => number };\n'],
    [
      'a function expression',
      'export const f = function (x: number): number { return x; } as (x: number) => number;\n',
    ],
  ])('rejects a wrapped function in %s without TSDoc', async (_case, code) => {
    expect(await docRules(code)).toContain('jsdoc/require-jsdoc');
  });

  it('does not ask for TSDoc on an anonymous callback that is cast', async () => {
    const code =
      '/**\n * Dobla.\n *\n * @param xs - Valores.\n * @returns Los dobles.\n */\nexport function f(xs: number[]): number[] {\n  return xs.map(((x: number): number => x * 2) as (x: number) => number);\n}\n';

    expect(await docRules(code)).toEqual([]);
  });
});

describe('check:docs on generators', () => {
  it('accepts an async generator documented with @yields', async () => {
    const code =
      '/**\n * Recorre las filas.\n *\n * @param n - Cantidad.\n * @yields Cada fila, en orden.\n */\n' +
      'export async function* rows(n: number): AsyncGenerator<number> {\n  for (let i = 0; i < n; i++) { yield await Promise.resolve(i); }\n}\n';

    expect(await docRules(code)).toEqual([]);
  });
});
