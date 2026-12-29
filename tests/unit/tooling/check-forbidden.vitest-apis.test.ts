// check:forbidden con los nombres de la API de Vitest (001 T007, devolución 3, B1 y B2): en el código del producto
// solo cuenta la API que el archivo carga de 'vitest' (import estático, dinámico o require), así una variable propia
// llamada test o it no se marca y no se abre un hueco; y un console que solo se le fija a un método de stderr, o que
// aparece en un tipo, no es salida a stdout.
import { afterEach, describe, expect, it } from 'vitest';

import { makeTree, removeTrees, runNode } from './fixture-tree.ts';

const check = (file: string, content: string): { status: number | null; stderr: string } =>
  runNode('scripts/check-forbidden.ts', ['--root', makeTree({ [file]: content })]);

afterEach(removeTrees);

describe('check:forbidden on product code that loads Vitest', () => {
  it.each([
    "import { test } from 'vitest';\ntest.skip('x', () => undefined);\n",
    "import { it as spec } from 'vitest';\nspec.only('x', () => undefined);\n",
    "export async function run(): Promise<void> {\n  const { it } = await import('vitest');\n  it.skip('x', () => undefined);\n}\n",
    "const { describe } = require('vitest');\ndescribe.only('x', () => undefined);\n",
  ])('reports the modifier in src/backend/domain %j', (content) => {
    const result = check('src/backend/domain/a.ts', content);

    expect(result.stderr).toContain('[focused-or-skipped-test]');
    expect(result.status).toBe(1);
  });

  it('reports a bare test.skip in a test file under src (control: test files keep the names)', () => {
    expect(check('src/frontend/app/a.spec.ts', "test.skip('x', () => undefined);\n").status).toBe(1);
  });
});

describe('check:forbidden on console mentions next to stderr', () => {
  it.each([
    'export const out = console.log.bind(console);\n',
    'export const out = console.error.bind(globalThis, console);\n',
    'export const sink: typeof console = console;\n',
    'export const out = (s: { bind(c: unknown): void }): void => s.bind(console);\n',
  ])('reports %j', (content) => {
    const result = check('src/backend/main/a.ts', content);

    expect(result.stderr).toContain('[console-log]');
    expect(result.status).toBe(1);
  });

  it.each([
    'export const warn = console.warn.call(console, 1);\n',
    'export const errorTo = (args: unknown[]): void => {\n  console.error.apply(console, args);\n};\n',
    'export type Log = typeof console.log;\n',
  ])('accepts %j', (content) => {
    expect(check('src/backend/main/a.ts', content).status).toBe(0);
  });
});
