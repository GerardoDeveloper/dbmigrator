// check:forbidden y los módulos genéricos de lib (015 T033a (e) y (f), FR-042): ningún nombre de motor dentro de las
// carpetas lib de los cuatro lenguajes, aunque las de Go y Java estén dentro de src/backend/drivers/; y cada módulo de
// src/backend/lib/<módulo>/ con README.md y una prueba propia en tests/<proyecto>/lib/<módulo>/ que Vitest corre y que
// tiene al menos un caso. Cada prueba arma su árbol temporal; nada depende del repositorio real.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { makeTree, removeTrees, runNode } from './fixture-tree.ts';

const CLI = 'scripts/check-forbidden.ts';
const README = '# frame\n\nCodificador de tramas genérico.\n';
const GOOD_TEST =
  "import { describe, expect, it } from 'vitest';\n\nimport { frameSize } from '@lib/frame';\n\n" +
  "describe('frame', () => {\n  it('encodes', () => {\n    expect(frameSize(new Uint8Array(1))).toBe(5);\n  });\n});\n";
// Import del módulo «m» por su alias, para anteponer a cada variante: sin él, ninguna prueba cuenta (hallazgo 9).
const M_IMPORT = "import { one } from '@lib/m';\n\nvoid one;\n";
// La prueba buena del módulo «m»: importa el módulo y tiene un caso.
const M_TEST =
  "import { expect, it } from 'vitest';\n\nimport { one } from '@lib/m';\n\nit('is one', () => {\n  expect(one).toBe(1);\n});\n";

// Un módulo bien ubicado, agnóstico y con pruebas: el control positivo de todas las pruebas de este archivo.
const GOOD_MODULE: Readonly<Record<string, string>> = {
  'src/backend/lib/frame/index.ts': 'export const frameSize = (payload: Uint8Array): number => payload.length + 4;\n',
  'src/backend/lib/frame/README.md': README,
  'tests/unit/lib/frame/frame.test.ts': GOOD_TEST,
};

function check(files: Readonly<Record<string, string>>): { status: number | null; stderr: string } {
  const { status, stderr } = runNode(CLI, ['--root', makeTree(files)]);
  return { status, stderr };
}

// Archivos de un módulo «m» con README y el archivo de prueba indicado.
const moduleWithTest = (testPath: string, content: string): Record<string, string> => ({
  'src/backend/lib/m/index.ts': 'export const one = 1;\n',
  'src/backend/lib/m/README.md': README,
  [testPath]: content,
});

// El módulo bueno sin su README.md, para sumarle la variante a probar.
const withoutReadme = (): Record<string, string> =>
  Object.fromEntries(Object.entries(GOOD_MODULE).filter(([path]) => !path.endsWith('/README.md')));

afterEach(removeTrees);

describe('check:forbidden accepts a well-placed generic module', () => {
  it('passes with a module that has its README.md and its own test', () => {
    const result = check(GOOD_MODULE);

    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  });

  it('passes with an empty lib that only has .gitkeep', () => {
    expect(check({ 'src/backend/lib/.gitkeep': '' }).status).toBe(0);
  });

  it.each([
    ['a nested test folder', 'tests/unit/lib/m/codec/m.test.ts', M_TEST],
    ['a native test', 'tests/unit/lib/m/m.native.test.ts', M_TEST],
    ['a contract test', 'tests/contract/lib/m/m.test.ts', M_TEST],
    [
      'test() instead of it()',
      'tests/unit/lib/m/m.test.ts',
      `${M_IMPORT}import { test } from 'vitest';\ntest('a', () => {});\n`,
    ],
    [
      'a parameterized case',
      'tests/unit/lib/m/m.test.ts',
      `${M_IMPORT}import { it } from 'vitest';\nit.each([1])('a %i', () => {});\n`,
    ],
    [
      'an aliased it',
      'tests/unit/lib/m/m.test.ts',
      `${M_IMPORT}import { it as spec } from 'vitest';\nspec('a', () => {});\n`,
    ],
  ])('counts %s as a test of the module', (_label, testPath, content) => {
    const result = check(moduleWithTest(testPath, content));

    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  });
});

describe('check:forbidden does not hide a lib folder it cannot read', () => {
  it('fails when src/backend/lib exists but is not a directory', () => {
    // Solo una carpeta que no existe significa «no hay módulos»: un archivo en su lugar (ENOTDIR) no se puede revisar,
    // y darlo por cumplido escondería la falla.
    const result = check({ 'src/backend/lib': 'not a folder\n' });

    expect(result.stderr).toContain('ENOTDIR');
    expect(result.status).not.toBe(0);
  });

  it('fails when tests exists but is not a directory', () => {
    const result = check({
      'src/backend/lib/m/index.ts': 'export const one = 1;\n',
      'src/backend/lib/m/README.md': README,
      tests: 'not a folder\n',
    });

    expect(result.stderr).toContain('ENOTDIR');
    expect(result.status).not.toBe(0);
  });

  it('still treats a missing lib folder as a lib without modules', () => {
    // Control: sin src/backend/lib el control no tiene nada que revisar y no falla.
    expect(check({ 'src/backend/application/a.ts': 'export const a = 1;\n' }).status).toBe(0);
  });
});

describe('check:forbidden rejects a lib module without its tests (T033(f))', () => {
  it.each([
    ['no test at all', 'tests/unit/other/x.test.ts', M_TEST],
    ['a test that Vitest does not run, next to the module', 'src/backend/lib/m/m.test.ts', M_TEST],
    ['a test outside any Vitest project', 'tests/fixtures/lib/m/m.test.ts', M_TEST],
    ['a benchmark instead of a test', 'tests/bench/lib/m/m.bench.ts', M_TEST],
    ['a test file outside the module folder', 'tests/unit/lib/m.test.ts', M_TEST],
    ['a test of another module', 'tests/unit/lib/other/m.test.ts', M_TEST],
    [
      'a test file without cases',
      'tests/unit/lib/m/m.test.ts',
      `${M_IMPORT}import { describe } from 'vitest';\ndescribe('m', () => {});\n`,
    ],
    ['an empty test file', 'tests/unit/lib/m/m.test.ts', ''],
    [
      'a case without a body',
      'tests/unit/lib/m/m.test.ts',
      `${M_IMPORT}import { it } from 'vitest';\nit.todo('later');\n`,
    ],
  ])('fails with %s', (_label, testPath, content) => {
    const result = check(moduleWithTest(testPath, content));

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('src/backend/lib/m:1: [lib-module-without-tests]');
  });
});

describe('check:forbidden rejects a lib module without its README.md (T033(f))', () => {
  it.each([
    ['missing', 'src/backend/lib/frame/NOTES.md', README],
    ['in lower case', 'src/backend/lib/frame/readme.md', README],
    ['empty', 'src/backend/lib/frame/README.md', ''],
    ['with only whitespace', 'src/backend/lib/frame/README.md', ' \n\t\n'],
  ])('fails with a README.md %s', (_label, path, content) => {
    const result = check({ ...withoutReadme(), [path]: content });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('src/backend/lib/frame:1: [lib-module-without-readme]');
  });

  it('fails when README.md is a folder', () => {
    const result = check({ ...withoutReadme(), 'src/backend/lib/frame/README.md/x.txt': 'x\n' });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('src/backend/lib/frame:1: [lib-module-without-readme]');
  });

  it('reports both rules for a module that only has .gitkeep', () => {
    const result = check({ 'src/backend/lib/empty/.gitkeep': '' });

    expect(result.stderr).toContain('src/backend/lib/empty:1: [lib-module-without-readme]');
    expect(result.stderr).toContain('src/backend/lib/empty:1: [lib-module-without-tests]');
  });

  it('fails with a file directly in src/backend/lib/, outside any module', () => {
    const result = check({ ...GOOD_MODULE, 'src/backend/lib/helpers.ts': 'export const one = 1;\n' });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('src/backend/lib/helpers.ts:1: [lib-file-outside-module]');
    expect(result.stderr).not.toContain('src/backend/lib/frame:');
  });
});

describe('check:forbidden rejects engine names in the lib folders of the four languages (T033(e))', () => {
  it.each([
    ['src/backend/lib/frame/index.ts', 'export const isPostgres = true;\n'],
    ['src/backend/drivers/go/internal/lib/frame/frame.go', 'package frame\n\nconst dialect = "postgres"\n'],
    ['src/backend/drivers/jvm/lib/frame/Frame.java', 'class Frame { String dialect = "postgres"; }\n'],
    ['src/backend/shell/crates/frame/src/lib.rs', 'pub const DIALECT: &str = "postgres";\n'],
  ])('fails when %s names postgres', (file, content) => {
    const result = check({ ...GOOD_MODULE, [file]: content });

    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(new RegExp(`${file}:\\d+: \\[engine-name-outside-plugins\\]`, 'u'));
  });

  it('fails when the Cargo.toml of a generic crate declares an engine driver', () => {
    const file = 'src/backend/shell/crates/frame/Cargo.toml';
    const result = check({
      ...GOOD_MODULE,
      [file]: '[package]\nname = "frame"\n\n[dependencies]\ntokio-postgres = "0.7"\n',
    });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`${file}:5: [engine-name-outside-plugins]`);
  });

  it('does not read .toml files outside the lib folders (control)', () => {
    const result = check({ ...GOOD_MODULE, 'src/backend/shell/Cargo.toml': '[dependencies]\npostgres = "0.19"\n' });

    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  });

  it.each([
    'src/backend/drivers/go/internal/lib/mysql/conn.go',
    'src/backend/drivers/jvm/lib/oracle/Conn.java',
    'src/backend/shell/crates/sqlite-pages/src/lib.rs',
  ])('fails when the path %s names an engine', (file) => {
    const result = check({ ...GOOD_MODULE, [file]: '// sin nombres\n' });

    expect(result.stderr).toContain(`${file}:1: [engine-name-outside-plugins]`);
  });

  it('still allows engine names in drivers outside their lib folders (control)', () => {
    const result = check({
      ...GOOD_MODULE,
      'src/backend/drivers/go/internal/dialect/dialect.go': 'package dialect\n\nconst name = "postgres"\n',
      'src/backend/drivers/jvm/src/main/java/Dialect.java': 'class Dialect { String name = "oracle"; }\n',
    });

    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  });
});

describe('check:forbidden checks lib modules in linear time', () => {
  // Escala sin reloj (015 FR-045): con N y 10·N módulos sin README ni pruebas, el total informado es exactamente
  // 2·N y 2·10·N; una búsqueda anidada no cambiaría el total, pero un corte temprano o un módulo perdido sí.
  it.each([1000, 10_000])('reports exactly two violations for each of %i bare modules', (count) => {
    const root = makeTree({ 'src/backend/lib/.gitkeep': '' });
    for (let index = 0; index < count; index += 1) {
      mkdirSync(join(root, 'src/backend/lib', `m${String(index)}`));
    }

    const result = runNode(CLI, ['--root', root]);

    expect(result.stderr).toContain(`check:forbidden: ${String(2 * count)} violación(es)\n`);
  });
});
