// check:forbidden sobre las APIs de prueba armadas con test.extend y el contexto de la prueba (001 T007, ronda 4 de
// test-breaker): controles positivos para que la regla no marque un skip que no es de Vitest.
import { afterEach, describe, expect, it } from 'vitest';

import { makeTree, removeTrees, runNode } from './fixture-tree.ts';

const check = (file: string, content: string): { status: number | null; stderr: string } =>
  runNode('scripts/check-forbidden.ts', ['--root', makeTree({ [file]: content })]);

afterEach(removeTrees);

const HEADER = "import { expect, test } from 'vitest';\n\n";
const EXTENDED = 'const dbTest = test.extend({ n: async ({}, use) => {\n  await use(1);\n} });\n\n';
const PLAN = 'const plan = { skip: (n: number): number => n };\n\n';

describe('check:forbidden on extended test APIs and the test context', () => {
  it.each([
    // Extensión encadenada: t2 se arma sobre dbTest.
    `${HEADER}${EXTENDED}const t2 = dbTest.extend({});\nt2.skip('a', () => {\n  expect(1).toBe(1);\n});\n`,
    // Extensión en el código del producto que importa 'vitest'.
    `${HEADER}const t = (test).extend({});\nt.only('a', () => undefined);\n`,
    // skip desestructurado con otro nombre.
    `${HEADER}test('a', ({ skip: s }) => {\n  s();\n});\n`,
    // El contexto de una prueba de una API extendida, con opciones antes del callback.
    `${HEADER}${EXTENDED}dbTest('a', {}, function (c) {\n  c.skip();\n});\n`,
  ])('reports %j', (content) => {
    const result = check('src/backend/domain/a.ts', content);

    expect(result.stderr).toContain('[focused-or-skipped-test]');
    expect(result.status).toBe(1);
  });

  it.each([
    // skip de otros objetos dentro de la prueba: son dominio.
    `${HEADER}${PLAN}test('a', (ctx) => {\n  const rows = [1, 2];\n  expect(plan.skip(1) + rows.slice(1).length).toBe(2);\n  expect(ctx.task.name).toBe('a');\n});\n`,
    // El callback de each recibe la fila, no el contexto.
    `${HEADER}test.each([{ skip: (): number => 1 }])('a', (row) => {\n  expect(row.skip()).toBe(1);\n});\n`,
    // Un callback cualquiera que no es de una prueba.
    `${HEADER}${PLAN}[1].map((p) => plan.skip(p));\nconst other = { extend: (): typeof plan => plan };\nconst x = other.extend();\nx.skip(1);\n`,
    // Una skip suelta que no viene del contexto.
    `${HEADER}const skip = (): number => 1;\ntest('a', () => {\n  expect(skip()).toBe(1);\n});\n`,
  ])('accepts %j', (content) => {
    const result = check('src/backend/domain/a.ts', content);

    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  });
});
