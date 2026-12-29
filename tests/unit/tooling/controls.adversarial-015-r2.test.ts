// test-breaker, ronda 2, sobre los controles de la 015 (T036a (a), FR-045; 011 T010, documentation-standard.md):
// código que un desarrollador escribe a diario. De un lado, copias acumuladas O(n²) que el lint no ve (falso
// negativo); del otro, código correcto que el control rechaza y obliga a apagar la regla (falso positivo).
import { join } from 'node:path';

import { ESLint } from 'eslint';
import tseslint from 'typescript-eslint';
import { describe, expect, it } from 'vitest';

import { REPO_ROOT } from './fixture-tree.ts';

const lint = new ESLint({ cwd: REPO_ROOT, overrideConfig: [tseslint.configs.disableTypeChecked] });
const docs = new ESLint({
  cwd: REPO_ROOT,
  overrideConfigFile: join(REPO_ROOT, 'eslint.docs.config.js'),
  allowInlineConfig: false,
});
const SPREAD = /^Spread o concat acumulativo/u;

async function restrictedMessages(code: string): Promise<string[]> {
  const [result] = await lint.lintText(`${code}\n`, {
    filePath: join(REPO_ROOT, 'src/backend/application/efficiency.ts'),
  });
  const messages = result?.messages ?? [];
  expect(messages.filter((message) => message.fatal === true)).toEqual([]);
  return messages.filter((message) => message.ruleId === 'no-restricted-syntax').map((message) => message.message);
}

async function docRules(code: string): Promise<string[]> {
  const [result] = await docs.lintText(code, { filePath: join(REPO_ROOT, 'src/backend/application/r2-docs.ts') });
  return (result?.messages ?? []).map((message) => `${message.ruleId ?? 'fatal'}: ${message.message}`);
}

describe('T036a (a), round 2: copies of the accumulator that are not spreads', () => {
  it.each([
    // Idioma inmutable de Map: copia el mapa entero en cada vuelta.
    ['a Map copied and extended in reduce', 'xs.reduce((m, x) => new Map(m).set(x.k, x), new Map());'],
    ['a Set copied and extended in reduce', 'xs.reduce((s, x) => new Set(s).add(x), new Set());'],
    // ES2023: toSpliced y with devuelven una copia del arreglo entero.
    ['a signal updated with toSpliced in a loop', 'for (const x of xs) { items.update((l) => l.toSpliced(0, 0, x)); }'],
    ['an array replaced with with() in a loop', 'for (const [i, v] of pairs) { list = list.with(i, v); }'],
  ])('rejects %s', async (_case, code) => {
    expect(await restrictedMessages(code)).toEqual([expect.stringMatching(SPREAD)]);
  });
});

describe('T036a (a), round 2: a per-item copy is not an accumulated copy', () => {
  it('allows a reduce into a Map whose nested map callback returns a copy of each item', async () => {
    // El acumulado es el Map, que se muta; la copia es de cada ítem, O(campos). La versión con flecha concisa del
    // mismo callback no se marca: con un cuerpo de bloque tampoco debería.
    const code =
      'groups.reduce((acc, g) => { acc.set(g.id, g.items.map((i) => { return { ...i, group: g.id }; })); ' +
      'return acc; }, new Map());';

    expect(await restrictedMessages(code)).toEqual([]);
  });
});

describe('check:docs, round 2: the TSDoc tag for type parameters', () => {
  it('accepts @typeParam on a generic function', async () => {
    // TSDoc documenta los parámetros de tipo con @typeParam; @template es de JSDoc y tsdoc/syntax lo rechaza.
    const code =
      '/**\n * Devuelve el mismo valor.\n *\n * @typeParam T - Tipo del valor.\n * @param x - Valor.\n' +
      ' * @returns El mismo valor.\n */\nexport function same<T>(x: T): T {\n  return x;\n}\n';

    expect(await docRules(code)).toEqual([]);
  });

  it('accepts @typeParam on a generic class', async () => {
    const code =
      '/**\n * Guarda un valor.\n *\n * @typeParam T - Tipo del valor.\n */\nexport class Box<T> {\n' +
      '  /**\n   * Crea la caja.\n   *\n   * @param value - Valor guardado.\n   */\n' +
      '  constructor(readonly value: T) {}\n}\n';

    expect(await docRules(code)).toEqual([]);
  });

  it('rejects the JSDoc @template, which TSDoc does not define', async () => {
    // Control: la etiqueta que hoy sugiere jsdoc/check-tag-names en lugar de @typeParam la rechaza tsdoc/syntax.
    const code =
      '/**\n * Devuelve el mismo valor.\n *\n * @template T - Tipo del valor.\n * @param x - Valor.\n' +
      ' * @returns El mismo valor.\n */\nexport function same<T>(x: T): T {\n  return x;\n}\n';

    expect(await docRules(code)).toEqual([expect.stringMatching(/^tsdoc\/syntax: tsdoc-undefined-tag/u)]);
  });
});

describe('check:docs, round 2: async functions that throw', () => {
  it('accepts an async method that inherits its contract with {@inheritDoc}', async () => {
    const code =
      '/** Lee lotes. */\nexport class Reader {\n  /** {@inheritDoc SourcePort.read} */\n' +
      "  async read(n: number): Promise<void> {\n    if (n < 0) { throw new RangeError('n'); }\n" +
      '    await Promise.resolve();\n  }\n}\n';

    expect(await docRules(code)).toEqual([]);
  });

  it('rejects an async function that only rethrows from its catch', async () => {
    const code =
      '/** Corre el paso. */\nexport async function run(): Promise<void> {\n' +
      '  try { await Promise.resolve(); } catch (error) { throw error; }\n}\n';

    expect(await docRules(code)).toEqual(['jsdoc/require-throws: Missing JSDoc @throws declaration.']);
  });
});
