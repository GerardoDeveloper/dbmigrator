// check:forbidden ante alias (001 T007, devolución 2, M1 y M2): los modificadores de prueba cuentan solo sobre una API
// de Vitest, también con su alias importado; y toda mención de console que no sea el objeto directo de un método de
// stderr es salida a stdout, sin importar por qué alias o desestructuración llegue.
import { afterEach, describe, expect, it } from 'vitest';

import { makeTree, removeTrees, runNode } from './fixture-tree.ts';

const check = (content: string): { status: number | null; stderr: string } =>
  runNode('scripts/check-forbidden.ts', ['--root', makeTree({ 'tests/unit/a.test.ts': content })]);

afterEach(removeTrees);

describe('check:forbidden on aliases of the Vitest APIs', () => {
  it.each([
    "import { it as spec } from 'vitest';\nspec.skip('x', () => {});\n",
    "import { describe as group } from 'vitest';\ngroup.only('x', () => {});\n",
    "import * as v from 'vitest';\nv.it.todo('x');\n",
    "import { test } from 'vitest';\ntest.runIf(false)('x', () => {});\n",
    "suite.skipIf(true)('x', () => {});\n",
    "bench.skip('x', () => {});\n",
  ])('reports the modifier in %j', (content) => {
    const result = check(content);

    expect(result.stderr).toContain('[focused-or-skipped-test]');
    expect(result.status).toBe(1);
  });

  it.each([
    "import { it } from 'vitest';\nconst plan = { skip: new Set<string>() };\nit('x', () => plan.skip.has('t'));\n",
    "import { expect as spec } from 'vitest';\nspec.only = 1;\n",
    "import { it as spec } from './local.ts';\nspec.skip('x');\n",
    'const cursor = { skip: (n: number) => n };\ncursor.skip(2);\n',
    'export const step = (list: { only(): void }): void => {\n  list.only();\n};\n',
  ])('does not report a modifier on something that is not a Vitest API in %j', (content) => {
    expect(check(content).status).toBe(0);
  });
});

describe('check:forbidden on every mention of console', () => {
  it.each([
    'const out = console;\nout.log(1);\n',
    'const { console: c } = globalThis;\nc.log(1);\n',
    'const sinks = { console };\nsinks.console.log(1);\n',
    'const sinks = { out: console };\n',
    "globalThis['console'].log(1);\n",
    'window.console.info(1);\n',
    'const { error, log } = console;\n',
    'export default console;\n',
    'const write = (sink = console): void => sink.log(1);\n',
    'const c = globalThis.console;\n',
  ])('reports %j', (content) => {
    const result = check(content);

    expect(result.stderr).toContain('[console-log]');
    expect(result.status).toBe(1);
  });

  it.each([
    'console.error(1);\nconsole.warn(2);\nconsole.trace(3);\nconsole.assert(true);\n',
    "(console as Console).error(1);\nconsole!.warn(2);\nconsole['error'](3);\n",
    'const report = console.error;\nreport(1);\n',
    'export const options = { console: false };\n',
    'export interface Sinks {\n  readonly console: boolean;\n}\n',
    'export class Sinks {\n  console = 0;\n}\n',
    'export const read = (s: { console: number }): number => s.console;\n',
  ])('does not report %j', (content) => {
    expect(check(content).status).toBe(0);
  });
});
