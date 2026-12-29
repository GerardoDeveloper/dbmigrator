// check:forbidden y el import del módulo en la prueba de un módulo de lib (015 T033a (f), FR-042, hallazgo 9): la
// prueba cuenta solo si importa un valor de su módulo, por el alias @lib/<módulo> o por una ruta relativa que cae en
// src/backend/lib/<módulo>/, con un import estático, un re-export o un import(). Un `import type` de toda la
// declaración no carga el módulo y no alcanza.
import { afterEach, describe, expect, it } from 'vitest';

import { makeTree, removeTrees, runNode } from './fixture-tree.ts';

const MODULE = {
  'src/backend/lib/m/index.ts': 'export const one = 1;\nexport type One = 1;\n',
  'src/backend/lib/m/codec/index.ts': 'export const two = 2;\n',
  'src/backend/lib/m/README.md': '# m\n\nMódulo genérico.\n',
};
const CASE = "import { expect, it } from 'vitest';\n\nit('runs', () => {\n  expect(1).toBe(1);\n});\n";

function check(imports: string, testPath = 'tests/unit/lib/m/m.test.ts'): { status: number | null; stderr: string } {
  const { status, stderr } = runNode('scripts/check-forbidden.ts', [
    '--root',
    makeTree({ ...MODULE, [testPath]: `${imports}\n${CASE}` }),
  ]);
  return { status, stderr };
}

afterEach(removeTrees);

describe('check:forbidden counts a lib test that imports its module', () => {
  it.each([
    ['the alias', "import { one } from '@lib/m';\nvoid one;"],
    ['a subpath of the alias', "import { two } from '@lib/m/codec';\nvoid two;"],
    ['a relative path to the index', "import { one } from '../../../../src/backend/lib/m/index.ts';\nvoid one;"],
    ['a relative path to the folder', "import { one } from '../../../../src/backend/lib/m';\nvoid one;"],
    ['a side-effect import', "import '@lib/m';"],
    ['a namespace import', "import * as m from '@lib/m';\nvoid m;"],
    ['a re-export', "export { one } from '@lib/m';"],
    ['a dynamic import', "void import('@lib/m');"],
    [
      'a value import next to a type import',
      "import type { One } from '@lib/m';\nimport { one } from '@lib/m';\nvoid one;",
    ],
  ])('counts %s', (_case, imports) => {
    const result = check(imports);

    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  });

  it('resolves a relative import from a nested test folder', () => {
    const result = check(
      "import { two } from '../../../../../src/backend/lib/m/codec/index.ts';\nvoid two;",
      'tests/unit/lib/m/codec/codec.test.ts',
    );

    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  });
});

describe('check:forbidden rejects a lib test that does not import its module', () => {
  it.each([
    ['no import at all', ''],
    ['only an import type', "import type { One } from '@lib/m';\nconst x: One = 1;\nvoid x;"],
    ['only an export type', "export type { One } from '@lib/m';"],
    ['another module with the same prefix', "import { one } from '@lib/mx';\nvoid one;"],
    [
      'another lib module by relative path',
      "import { one } from '../../../../src/backend/lib/other/index.ts';\nvoid one;",
    ],
    ['a relative path that misses the root', "import { one } from '../../../src/backend/lib/m/index.ts';\nvoid one;"],
    ['a package named like the module', "import { one } from 'm';\nvoid one;"],
    ['the module named in a string', "const name = '@lib/m';\nvoid name;"],
    ['a dynamic import of a computed path', "const p = '@lib/m';\nvoid import(p);"],
  ])('fails with %s', (_case, imports) => {
    const result = check(imports);

    expect(result.stderr).toContain('src/backend/lib/m:1: [lib-module-without-tests]');
    expect(result.status).toBe(1);
  });
});
