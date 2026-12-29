// Toda prueba con al menos una aserción (001 T004 y T006, devolución 3, H1, M1 y M2; revisión I2): la exigen en
// `make verify` las dos reglas de aserción de ESLint, vitest/expect-expect y sonarjs/assertions-in-tests, en lugar de
// `expect.requireAssertions` de Vitest, que solo cuenta `expect`. Se cuentan los errores de las dos: una prueba pasa
// solo si ninguna la marca. Una propiedad de fast-check o un benchmark sueltos fallan; envueltos en expect pasan
// (convención de scripts/README.md). El assert de Vitest suelto también falla. Las pruebas de tipos pasan.
import { join } from 'node:path';

import { ESLint } from 'eslint';
import tseslint from 'typescript-eslint';
import { describe, expect, it } from 'vitest';

import { REPO_ROOT } from './fixture-tree.ts';

const eslint = new ESLint({ cwd: REPO_ROOT, overrideConfig: [tseslint.configs.disableTypeChecked] });
const HEADER = "import { assert, assertType, expect, expectTypeOf, it, test } from 'vitest';\n\n";
const ASSERTION_RULES = new Set(['vitest/expect-expect', 'sonarjs/assertions-in-tests']);
const FC = 'declare const fc: { assert(p: unknown): void; property(...a: unknown[]): unknown };\n\n';
const PROPERTY = 'fc.property((n: number) => n + 0 === n)';
const BENCH = "bench('sum', () => 1 + 1).run({ iterations: 2 })";

async function assertionErrors(file: string, body: string): Promise<number> {
  const [result] = await eslint.lintText(HEADER + body, { filePath: join(REPO_ROOT, file) });
  return (result?.messages ?? []).filter((message) => ASSERTION_RULES.has(message.ruleId ?? '')).length;
}

describe('ESLint on tests without assertions', () => {
  it.each([
    ['tests/unit/a.test.ts', "it('runs', () => {\n  const total = 1 + 1;\n  void total;\n});\n"],
    ['tests/unit/a.test.ts', "test('runs', () => {});\n"],
    ['tests/bench/a.bench.ts', "test('runs', () => {\n  void 1;\n});\n"],
    ['src/frontend/app/a.spec.ts', "it('renders', () => {});\n"],
  ])('reports %s with %j', async (file, body) => {
    expect(await assertionErrors(file, body)).toBeGreaterThan(0);
  });

  it.each([
    ['a loose fast-check property', `${FC}it('adds zero', () => {\n  fc.assert(${PROPERTY});\n});\n`],
    ['a loose Vitest 5 benchmark', `test('sums', async ({ bench }) => {\n  await ${BENCH};\n});\n`],
    ['a chai assert from Vitest', "it('adds', () => {\n  assert.strictEqual(1 + 1, 2);\n});\n"],
  ])('reports %s, because sonarjs does not count it as an assertion', async (_case, body) => {
    expect(await assertionErrors('tests/unit/a.test.ts', body)).toBeGreaterThan(0);
  });
});

describe('ESLint on legitimate tests', () => {
  it.each([
    ['an expect', "it('adds', () => {\n  expect(1 + 1).toBe(2);\n});\n"],
    ['a soft expect', "it('adds', () => {\n  expect.soft(1 + 1).toBe(2);\n});\n"],
    ['a type test', "it('narrows', () => {\n  expectTypeOf<'a'>().toEqualTypeOf<'a'>();\n});\n"],
    ['a type assertion', "it('types', () => {\n  assertType<string>('a');\n});\n"],
    [
      'a wrapped fast-check property',
      `${FC}it('adds zero', () => {\n  expect(() => fc.assert(${PROPERTY})).not.toThrow();\n});\n`,
    ],
    [
      'a benchmark that compares its result',
      `test('sums', async ({ bench }) => {\n  expect(await ${BENCH}).toBeDefined();\n});\n`,
    ],
  ])('accepts %s', async (_case, body) => {
    expect(await assertionErrors('tests/unit/a.test.ts', body)).toBe(0);
  });
});
