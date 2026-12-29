// Ronda 4 de test-breaker sobre check:forbidden (001 T007), punto único: scripts/check-forbidden/test-apis.ts. La regla
// de modificadores solo marca una cadena que empieza en un nombre de la API de Vitest (it, test, describe, suite, bench
// o un alias importado de 'vitest'). Las dos formas documentadas de Vitest 5 que crean otra API de prueba o saltean
// desde adentro quedan afuera: `test.extend` (fixtures; devuelve una API completa con only y skip) y `ctx.skip()` del
// contexto de la prueba. Las dos son patrones habituales, no rebuscados.
import { afterEach, describe, expect, it } from 'vitest';

import { makeTree, removeTrees, runNode } from './fixture-tree.ts';

const check = (file: string, content: string): { status: number | null; stderr: string } =>
  runNode('scripts/check-forbidden.ts', ['--root', makeTree({ [file]: content })]);

afterEach(removeTrees);

const HEADER = "import { expect, test } from 'vitest';\n\n";
// API de prueba con fixtures, como la recomienda la guía de Vitest («Test Context»).
const EXTENDED = 'const dbTest = test.extend({ n: async ({}, use) => {\n  await use(1);\n} });\n\n';

describe('check:forbidden on a test API built with test.extend', () => {
  it.each([
    // Enfoca una sola prueba: las demás del archivo dejan de correr.
    `${HEADER}${EXTENDED}dbTest.only('a', ({ n }) => {\n  expect(n).toBe(1);\n});\n`,
    // Saltea una prueba.
    `${HEADER}${EXTENDED}dbTest.skip('a', ({ n }) => {\n  expect(n).toBe(1);\n});\n`,
    // Saltea un grupo entero desde la API extendida.
    `${HEADER}${EXTENDED}dbTest.describe.skip('group', () => {\n  dbTest('a', ({ n }) => {\n    expect(n).toBe(1);\n  });\n});\n`,
  ])('rejects in tests/ %j', (content) => {
    const result = check('tests/unit/a.test.ts', content);

    expect(result.stderr).toContain('[focused-or-skipped-test]');
    expect(result.status).not.toBe(0);
  });
});

describe('check:forbidden on a test that skips itself through its context', () => {
  it.each([
    // ctx.skip() del contexto de la prueba: la marca como salteada al ejecutar.
    `${HEADER}test('a', (ctx) => {\n  ctx.skip();\n  expect(1).toBe(1);\n});\n`,
    // La misma función desestructurada del contexto.
    `${HEADER}test('a', ({ skip }) => {\n  skip();\n  expect(1).toBe(1);\n});\n`,
  ])('rejects in tests/ %j', (content) => {
    const result = check('tests/unit/a.test.ts', content);

    expect(result.stderr).toContain('[focused-or-skipped-test]');
    expect(result.status).not.toBe(0);
  });
});
