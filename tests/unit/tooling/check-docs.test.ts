// check:docs, parte TS (011 T010, 015 T008): la configuración real de eslint.docs.config.js, con las mismas opciones
// que el script de package.json. Una función, método, constructor, función flecha con nombre o clase sin TSDoc falla;
// también las privadas y las anidadas. Un callback anónimo no cuenta.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

import { REPO_ROOT } from './fixture-tree.ts';

const eslint = new ESLint({
  cwd: REPO_ROOT,
  overrideConfigFile: join(REPO_ROOT, 'eslint.docs.config.js'),
  allowInlineConfig: false,
});
const FILE = 'src/backend/application/docs.ts';

async function docRules(code: string, file = FILE): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath: join(REPO_ROOT, file) });
  return (result?.messages ?? []).map((message) => message.ruleId ?? 'fatal');
}

// Un comentario de documentación completo para una función sin parámetros que devuelve algo.
const DOC = '/**\n * Suma uno.\n *\n * @returns El valor nuevo.\n */\n';

describe('check:docs requires documentation', () => {
  it.each([
    ['a function declaration', 'export function f(): number { return 1; }'],
    ['a private function', 'function f(): number { return 1; }\nexport const g = f;'],
    ['a named arrow function', 'export const f = (): number => 1;'],
    ['a named function expression', 'export const f = function (): number { return 1; };'],
    ['a class', 'export class A {}'],
    ['a class expression', 'export const A = class {};'],
    ['an object method', `${DOC}export const f = (): object => ({ m(): number { return 1; } });`],
    ['an arrow in an object property', `${DOC}export const f = (): object => ({ m: (): number => 1 });`],
    ['an assigned arrow', `${DOC}export function f(o: { m: () => number }): void { o.m = (): number => 1; }`],
    ['a default export', 'export default (): number => 1;'],
    ['an empty function', 'export function f(): void {}'],
  ])('rejects %s without TSDoc', async (_case, code) => {
    expect(await docRules(`${code}\n`)).toContain('jsdoc/require-jsdoc');
  });

  it.each([
    ['a constructor', 'constructor() { this.a = 1; }'],
    ['a private method', '#m(): number { return 1; }'],
    ['a method named private', 'private m(): number { return 1; }'],
    ['a getter', 'get m(): number { return 1; }'],
    ['an arrow class field', 'readonly m = (): number => 1;'],
  ])('rejects %s without TSDoc inside a documented class', async (_case, member) => {
    const code = `/** Guarda un valor. */\nexport class A {\n  a = 0;\n  ${member}\n}\n`;

    expect(await docRules(code)).toContain('jsdoc/require-jsdoc');
  });

  it('rejects a nested named function inside a documented one', async () => {
    const code = `${DOC}export function f(): number {\n  const inner = (): number => 1;\n  return inner();\n}\n`;

    expect(await docRules(code)).toEqual(['jsdoc/require-jsdoc']);
  });

  it('does not ask for documentation on anonymous callbacks', async () => {
    const doc = '/**\n * Suma uno.\n *\n * @param xs - Valores.\n * @returns Los valores nuevos.\n */\n';
    const code = `${doc}export function f(xs: number[]): number[] {\n  return xs.map((x) => x + 1).filter(function (x) { return x > 1; });\n}\n`;

    expect(await docRules(code)).toEqual([]);
  });
});

describe('check:docs checks the tags against the signature', () => {
  it.each([
    ['jsdoc/require-param', '/**\n * Suma.\n *\n * @returns La suma.\n */\nexport const f = (a: number): number => a;'],
    [
      'jsdoc/check-param-names',
      '/**\n * Suma.\n *\n * @param b - Otro.\n * @returns La suma.\n */\nexport const f = (a: number): number => a;',
    ],
    [
      'jsdoc/require-param-description',
      '/**\n * Suma.\n *\n * @param a\n * @returns La suma.\n */\nexport const f = (a: number): number => a;',
    ],
    ['jsdoc/require-returns', '/**\n * Suma uno.\n */\nexport function f(): number { return 1; }'],
    [
      'jsdoc/require-returns-description',
      '/**\n * Suma uno.\n *\n * @returns\n */\nexport function f(): number { return 1; }',
    ],
    ['jsdoc/require-throws', `${DOC}export function f(): number { throw new Error('x'); }`],
    ['jsdoc/require-description', '/**\n * @returns Uno.\n */\nexport function f(): number { return 1; }'],
    ['jsdoc/check-tag-names', '/**\n * Suma uno.\n *\n * @return Uno.\n */\nexport function f(): number { return 1; }'],
    [
      'jsdoc/no-types',
      '/**\n * Suma.\n *\n * @param {number} a - Valor.\n * @returns Uno.\n */\nexport const f = (a: number): number => a;',
    ],
    [
      'tsdoc/syntax',
      '/**\n * Suma uno.\n *\n * @returns Uno {sin cerrar.\n */\nexport function f(): number { return 1; }',
    ],
    [
      'tsdoc/syntax',
      '/**\n * Suma uno.\n *\n * @param a Sin guion.\n * @returns Uno.\n */\nexport const f = (a: number): number => a;',
    ],
  ])('reports %s', async (rule, code) => {
    expect(await docRules(`${code}\n`)).toContain(rule);
  });

  it('accepts a complete TSDoc block with the project conventions', async () => {
    const code = [
      '/**',
      ' * Lee el siguiente lote de filas.',
      ' *',
      ' * @param limit - Filas por lote; mayor que cero.',
      ' * @param options - Opciones desestructuradas; se documentan por su raíz.',
      ' * @returns El lote, o `null` si terminó.',
      ' * @throws {RangeError} Si `limit` no es positivo.',
      ' *',
      ' * @remarks',
      ' * Por qué: keyset y no OFFSET (§9.6).',
      ' * Complejidad: O(n) tiempo, O(1) memoria; n = filas del lote.',
      ' */',
      'export function next(limit: number, { signal }: { signal: AbortSignal }): string[] | null {',
      "  if (limit <= 0 || signal.aborted) { throw new RangeError('limit'); }",
      '  return null;',
      '}',
    ].join('\n');

    expect(await docRules(`${code}\n`)).toEqual([]);
  });

  it.each([
    [
      'CRLF line ends',
      '/**\r\n * Falla.\r\n *\r\n * @throws {Error} Siempre.\r\n */\r\nexport function f(): void {\r\n  throw new Error();\r\n}\r\n',
    ],
    ['a one-line block', '/** Falla. @throws {Error} Siempre. */\nexport function f(): void { throw new Error(); }\n'],
    [
      'a typed throws on the opening line',
      '/** @throws {Error} Siempre.\n * Falla. */\nexport function f(): void { throw new Error(); }\n',
    ],
  ])('accepts the type of @throws with %s', async (_case, code) => {
    expect((await docRules(code)).filter((rule) => rule === 'tsdoc/syntax')).toEqual([]);
  });

  it('still reports a brace that does not follow @throws', async () => {
    const code =
      '/**\n * Suma uno.\n *\n * @returns Uno {Error}.\n * @throws {Error} Nunca.\n */\nexport function f(): number { return 1; }\n';

    const [result] = await eslint.lintText(code, { filePath: join(REPO_ROOT, FILE) });

    expect(result?.messages.map((message) => `${String(message.line)}:${message.ruleId ?? ''}`)).toEqual([
      '4:tsdoc/syntax',
      '4:tsdoc/syntax',
    ]);
  });
});

describe('check:docs scope', () => {
  it.each([
    'scripts/a.ts',
    'scripts/a/b.mts',
    'src/backend/lib/a.cts',
    'a.config.js',
    'a.config.mjs',
    'a.cjs',
    'vitest.config.ts',
    'playwright.config.ts',
    'a.config.mts',
  ])('checks %s', async (file) => {
    expect(await docRules('function f() { return 1; }\nglobalThis.f = f;\n', file)).toContain('jsdoc/require-jsdoc');
  });

  it.each([
    'tests/unit/a.test.ts',
    'tests/support/a.ts',
    'src/frontend/app/a.spec.ts',
    'src/backend/tla-tsTest/run.tla.ts',
  ])('leaves %s out', async (file) => {
    expect(await eslint.isPathIgnored(join(REPO_ROOT, file))).toBe(true);
  });
});

describe('check:docs cannot be switched off from the code', () => {
  const disable = 'eslint-dis\u0061ble';

  it.each([
    `// ${disable}-next-line jsdoc/require-jsdoc -- motivo\nexport const f = (): number => 1;`,
    `/* ${disable} -- motivo */\nexport const f = (): number => 1;`,
    `/* eslint jsdoc/require-jsdoc: "\u006Fff" */\nexport const f = (): number => 1;`,
  ])('ignores the inline comment in %s', async (code) => {
    expect(await docRules(`${code}\n`)).toContain('jsdoc/require-jsdoc');
  });

  it('runs as its own npm script, without inline configuration and apart from lint and verify', () => {
    const manifest: unknown = JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf8'));
    const command = 'eslint --config eslint.docs.config.js --no-inline-config --max-warnings=0 .';

    expect(manifest).toHaveProperty(['scripts', 'check:docs'], command);
    expect(manifest).toHaveProperty(['scripts', 'lint'], expect.not.stringContaining('eslint.docs.config.js'));
    expect(manifest).toHaveProperty(['scripts', 'verify'], expect.not.stringContaining('check:docs'));
  });
});
