// check:forbidden y qué cuenta como caso en la prueba de un módulo de lib (015 T033a (f), FR-042): el cuerpo de un
// caso puede ser una función escrita en la llamada o una pasada por nombre; el nombre del caso o un `undefined` no son
// un cuerpo.
import { afterEach, describe, expect, it } from 'vitest';

import { makeTree, removeTrees, runNode } from './fixture-tree.ts';

const MODULE = {
  'src/backend/lib/m/index.ts': 'export const one = 1;\n',
  'src/backend/lib/m/README.md': '# m\n\nMódulo genérico.\n',
};
// Encabezado de cada variante: importa el módulo, sin lo cual ninguna prueba cuenta (hallazgo 9), y declara el cuerpo.
const BODY =
  "import { expect, it, test } from 'vitest';\n\nimport { one } from '@lib/m';\n\n" +
  'function checks(): void {\n  expect(one).toBe(1);\n}\n\n';

function check(testFile: string): { status: number | null; stderr: string } {
  const { status, stderr } = runNode('scripts/check-forbidden.ts', [
    '--root',
    makeTree({ ...MODULE, 'tests/unit/lib/m/m.test.ts': `${BODY}${testFile}\nvoid test;\n` }),
  ]);
  return { status, stderr };
}

afterEach(removeTrees);

describe('check:forbidden counts a test case by its body', () => {
  it.each([
    ['a body passed by name', "it('checks', checks);"],
    ['a parameterized case with a body passed by name', "it.each([1])('checks %i', checks);"],
    ['a body passed by name after the options', "it('checks', { timeout: 1000 }, checks);"],
  ])('counts %s', (_case, testFile) => {
    const result = check(testFile);

    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  });

  it.each([
    ['an undefined body', "it('later', undefined);\nvoid checks;"],
    ['a name held in a variable and no body', "const name = 'later';\nit.todo(name);\nvoid checks;"],
  ])('does not count %s', (_case, testFile) => {
    const result = check(testFile);

    expect(result.stderr).toContain('src/backend/lib/m:1: [lib-module-without-tests]');
    expect(result.status).not.toBe(0);
  });
});
