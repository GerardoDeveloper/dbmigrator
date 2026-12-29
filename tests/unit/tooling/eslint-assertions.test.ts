// Toda prueba con al menos una aserción (001 T004 y T006, devolución 3, H1, M1 y M2): la exige ESLint con
// vitest/expect-expect en `make verify`, en lugar de `expect.requireAssertions` de Vitest, que solo cuenta `expect`.
// Una prueba sin ninguna aserción sigue fallando; las pruebas de tipos, las propiedades de fast-check y los benchmarks
// de Vitest 5 pasan.
import { join } from 'node:path';

import { ESLint } from 'eslint';
import tseslint from 'typescript-eslint';
import { describe, expect, it } from 'vitest';

import { REPO_ROOT } from './fixture-tree.ts';

const eslint = new ESLint({ cwd: REPO_ROOT, overrideConfig: [tseslint.configs.disableTypeChecked] });
const HEADER = "import { assert, expect, expectTypeOf, it, test } from 'vitest';\n\n";

async function assertionErrors(file: string, body: string): Promise<number> {
  const [result] = await eslint.lintText(HEADER + body, { filePath: join(REPO_ROOT, file) });
  return (result?.messages ?? []).filter((message) => message.ruleId === 'vitest/expect-expect').length;
}

describe('ESLint on tests without assertions', () => {
  it.each([
    ['tests/unit/a.test.ts', "it('runs', () => {\n  const total = 1 + 1;\n  void total;\n});\n"],
    ['tests/unit/a.test.ts', "test('runs', () => {});\n"],
    ['tests/bench/a.bench.ts', "test('runs', () => {\n  void 1;\n});\n"],
    ['src/frontend/app/a.spec.ts', "it('renders', () => {});\n"],
  ])('reports %s with %j', async (file, body) => {
    expect(await assertionErrors(file, body)).toBe(1);
  });
});

describe('ESLint on legitimate tests without expect', () => {
  it.each([
    ['an expect', "it('adds', () => {\n  expect(1 + 1).toBe(2);\n});\n"],
    ['a soft expect', "it('adds', () => {\n  expect.soft(1 + 1).toBe(2);\n});\n"],
    ['an assert', "it('adds', () => {\n  assert.strictEqual(1 + 1, 2);\n});\n"],
    ['a type test', "it('narrows', () => {\n  expectTypeOf<'a'>().toEqualTypeOf<'a'>();\n});\n"],
    [
      'a fast-check property',
      'declare const fc: { assert(p: unknown): void; property(...a: unknown[]): unknown };\n\n' +
        "it('adds zero', () => {\n  fc.assert(fc.property((n: number) => n + 0 === n));\n});\n",
    ],
    [
      'a Vitest 5 benchmark',
      "test('sums', async ({ bench }) => {\n  await bench('sum', () => 1 + 1).run({ iterations: 2 });\n});\n",
    ],
  ])('accepts %s', async (_case, body) => {
    expect(await assertionErrors('tests/unit/a.test.ts', body)).toBe(0);
  });
});
