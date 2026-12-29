// check:forbidden sobre la sintaxis (001 T007, reescritura de la devolución 1): las reglas de TS y JS distinguen
// comentario, string y código, así que valen con cualquier forma de escribir el acceso y no marcan el texto de un
// string. Los marcadores de pendiente se arman con un escape porque esa regla sí es de texto, en cualquier lenguaje.
import { mkdirSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { makeTree, removeTrees, runNode } from './fixture-tree.ts';

const CLI = 'scripts/check-forbidden.ts';
const PENDING = 'T\u004FDO';
const FIX = 'F\u0049XME';

function check(root: string): { status: number | null; stderr: string } {
  const { status, stderr } = runNode(CLI, ['--root', root]);
  return { status, stderr };
}

const checkFiles = (files: Readonly<Record<string, string>>): { status: number | null; stderr: string } =>
  check(makeTree(files));

afterEach(removeTrees);

describe('check:forbidden reads property accesses as the compiler does', () => {
  it.each([
    ['console-log', 'console?.log(1);\n'],
    ['console-log', '(console).log(1);\n'],
    ['console-log', 'globalThis.console.log(1);\n'],
    ['console-log', 'console\n  // salto\n  .log(1);\n'],
    ['console-log', 'console.info(1);\n'],
    ['console-log', 'console.table([]);\n'],
    ['console-log', 'console[`log`](1);\n'],
    ['console-log', "console['\\u006cog'](1);\n"],
    ['console-log', 'const m = "log";\nconsole[m](1);\n'],
    ['console-log', 'const { log } = console;\n'],
    ['focused-or-skipped-test', "describe.only.each([1])('x', () => {});\n"],
    ['focused-or-skipped-test', "it.concurrent.only('x', () => {});\n"],
    ['focused-or-skipped-test', "it[`only`]('x', () => {});\n"],
    ['focused-or-skipped-test', "test /* nada */ .skip('x', () => {});\n"],
    ['focused-or-skipped-test', 'const run = it.skip;\n'],
  ])('reports %s in %j', (rule, content) => {
    const result = checkFiles({ 'tests/unit/a.test.ts': content });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`[${rule}]`);
  });

  it.each([
    "export const s = 'console.log(1); it.only(); describe.skip()';\n",
    'export const t = `console.log(${String(1)})`;\n',
    '// usar it.only(...) o console.log(...) está prohibido\nexport const a = 1;\n',
    'console.error("x"); console.warn("y");\n',
    'export const options = { skip: true };\nexport const read = (o: { skip: boolean }): boolean => o.skip;\n',
    'export const re = /it\\.only\\(|console\\.log/;\n',
  ])('does not report text, stderr output or plain properties in %j', (content) => {
    expect(checkFiles({ 'tests/unit/a.test.ts': content }).status).toBe(0);
  });
});

describe('check:forbidden reads comments as ESLint and TypeScript do', () => {
  const disable = 'eslint-dis\u0061ble';

  it.each([
    ['unjustified-lint-suppression', `/* ${disable} */\nexport const a = 1;\n`],
    ['unjustified-lint-suppression', `// ${disable}-line no-console --\nexport const a = 1;\n`],
    ['unjustified-lint-suppression', `export const a = 1; // ${disable}-line max-params\n`],
    ['inline-lint-config', '/*eslint max-params:0*/\nexport const a = 1;\n'],
    ['inline-lint-config', '/* eslint-env node */\nexport const a = 1;\n'],
    ['inline-lint-config', '/* global foo */\nexport const a = 1;\n'],
    ['inline-lint-config', '/* exported a */\nexport const a = 1;\n'],
    ['ts-ignore', '/* @ts-ign\u006Fre */\nexport const a = 1;\n'],
    ['ts-ignore', '/** @ts-noch\u0065ck */\nexport const a = 1;\n'],
  ])('reports %s in %j', (rule, content) => {
    const result = checkFiles({ 'src/backend/domain/a.ts': content });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`src/backend/domain/a.ts:1: [${rule}]`);
  });

  it.each([
    `/* ${disable} max-params -- generado por la herramienta */\nexport const a = 1;\n`,
    `export const a = 1; // ${disable}-line no-console -- el CLI escribe su ayuda\n`,
    '// global para todo el módulo, sin estado\nexport const a = 1;\n',
    '// eslint corre en verify y en CI\nexport const a = 1;\n',
    `export const s = '/* ${disable} */ @ts-ign\u006Fre';\n`,
  ])('does not report %j', (content) => {
    expect(checkFiles({ 'src/backend/domain/a.ts': content }).status).toBe(0);
  });
});

describe('check:forbidden pending markers', () => {
  it.each([`// ${PENDING}s del lote\n`, `// ${FIX}S\n`, `# ${PENDING} en un script\n`])(
    'reports the marker in %j',
    (content) => {
      expect(
        checkFiles({ 'scripts/dev/a.sh': content, 'src/backend/domain/a.ts': content.replace('#', '//') }).status,
      ).toBe(1);
    },
  );

  it('does not report the Spanish words «todo» and «todos»', () => {
    expect(checkFiles({ 'src/backend/domain/a.ts': '// revisa todos los lotes y todo el resto\n' }).status).toBe(0);
  });
});

describe('check:forbidden engine names outside plugins', () => {
  it.each([
    ['src/backend/application/a.ts', "export const e = 'postgr\\u0065s';\n"],
    ['src/backend/application/a.ts', "import pg from 'pg';\nexport const p = pg;\n"],
    ['src/backend/application/a.ts', 'export const PG = 1;\n'],
    ['src/backend/domain/a.ts', "export const store = 'sqlite';\n"],
    ['src/backend/infrastructure/app-db/a.ts', "export const engine = 'mysql';\n"],
    ['src/backend/infrastructure/other/a.ts', "import Database from 'better-sqlite3';\nexport const D = Database;\n"],
    ['src/frontend/app/a.html', '<p>MongoDB</p>\n'],
    ['src/backend/application/oracle/a.ts', 'export const a = 1;\n'],
    ['src/backend/application/pg.ts', 'export const a = 1;\n'],
    ['src/backend/infrastructure/other/sqlite-store.ts', 'export const a = 1;\n'],
  ])('reports %s with %j', (file, content) => {
    const result = checkFiles({ [file]: content });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`${file}:`);
    expect(result.stderr).toContain('[engine-name-outside-plugins]');
  });

  it.each([
    [
      'src/backend/infrastructure/app-db/sqlite-store.ts',
      "import Database from 'better-sqlite3';\nexport const D = Database;\n",
    ],
    [
      'src/backend/infrastructure/trace-store/open.ts',
      "import { DatabaseSync } from 'node:sqlite';\nexport const D = DatabaseSync;\n",
    ],
    [
      'src/backend/application/a.ts',
      "export const page = 1; export const pgCount = 2; export const css = 'pg-header';\n",
    ],
    ['src/frontend/app/a.html', '<p>Página 3, pg. 4</p>\n'],
  ])('allows %s with %j', (file, content) => {
    expect(checkFiles({ [file]: content }).stderr).toBe('');
  });
});

describe('check:forbidden symlinks', () => {
  it('reports a link that leaves the repository and a broken link', () => {
    const outside = makeTree({ 'real.ts': `// ${PENDING}: afuera\n` });
    const root = makeTree({ 'src/backend/domain/keep.ts': '' });
    symlinkSync(join(outside, 'real.ts'), join(root, 'src/backend/domain/out.ts'));
    symlinkSync(join(root, 'missing.ts'), join(root, 'src/backend/domain/broken.ts'));

    const result = check(root);

    expect(result.stderr).toContain('src/backend/domain/out.ts:1: [symlink-outside-repo]');
    expect(result.stderr).toContain('src/backend/domain/broken.ts:1: [symlink-outside-repo]');
    expect(result.stderr).not.toContain('afuera');
  });

  it('follows a linked folder inside the repository and stops at a cycle', () => {
    const root = makeTree({ 'shared/real.ts': `// ${PENDING}: completar\n`, 'src/backend/domain/keep.ts': '' });
    symlinkSync(join(root, 'shared'), join(root, 'src/backend/domain/linked'));
    mkdirSync(join(root, 'src/backend/lib'), { recursive: true });
    symlinkSync(join(root, 'src/backend'), join(root, 'src/backend/lib/loop'));

    const result = check(root);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('src/backend/domain/linked/real.ts:1: [pending-marker]');
  });
});

describe('check:forbidden is linear in the size of the input', () => {
  // Escala sin reloj (015 FR-045): con N y 10·N violaciones, el total informado es exactamente N y 10·N.
  it.each([1000, 10_000])('reports exactly %i violations of a file with that many lines', (count) => {
    const result = checkFiles({ 'src/backend/domain/gen.ts': `// ${FIX} x\n`.repeat(count) });

    expect(result.stderr).toContain(`check:forbidden: ${String(count)} violación(es)\n`);
  });

  it('lists the first violations and summarizes the rest', () => {
    const result = checkFiles({ 'src/backend/domain/gen.ts': `// ${FIX} x\n`.repeat(1500) });

    expect(result.stderr.split('\n').filter((line) => line.startsWith('src/'))).toHaveLength(1000);
    expect(result.stderr).toContain('500 violación(es) más sin listar');
  });

  it('survives a very deep expression without exhausting the call stack', () => {
    const sum = `export const total = ${Array.from({ length: 20_000 }, () => '1').join(' + ')};\n`;

    expect(checkFiles({ 'src/backend/lib/sum.ts': `${sum}console.log(total);\n` }).stderr).toContain('[console-log]');
  });
});
