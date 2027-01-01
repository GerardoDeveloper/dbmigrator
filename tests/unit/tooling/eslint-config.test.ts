// ESLint (001 T004, quickstart escenario 2): la configuración real del repositorio sobre código de prueba. Se apaga
// solo el análisis con tipos (los archivos no existen en el disco); el resto de las reglas corre igual que en `lint`.
import { join } from 'node:path';

import { ESLint } from 'eslint';
import tseslint from 'typescript-eslint';
import { describe, expect, it } from 'vitest';

import { REPO_ROOT } from './fixture-tree.ts';

const eslint = new ESLint({ cwd: REPO_ROOT, overrideConfig: [tseslint.configs.disableTypeChecked] });

async function ruleIds(file: string, code: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath: join(REPO_ROOT, file) });
  return (result?.messages ?? []).map((message) => message.ruleId ?? 'fatal');
}

const numberedLines = (count: number): string =>
  Array.from({ length: count }, (_, index) => `  total += ${String(index)};`).join('\n');

describe('ESLint layer imports', () => {
  it.each([
    ['src/backend/domain/a.ts', "import '@tauri-apps/api';\n"],
    ['src/backend/domain/a.ts', "import 'pg';\n"],
    ['src/backend/domain/a.ts', "import 'node:fs';\n"],
    ['src/backend/domain/a.ts', "import '@application/x';\n"],
    ['src/backend/application/a.ts', "import 'node:path';\n"],
    ['src/backend/application/a.ts', "import 'better-sqlite3';\n"],
    ['src/backend/shared/a.ts', "import 'fs';\n"],
    ['src/backend/main/a.ts', "import 'mysql2';\n"],
    ['src/backend/infrastructure/a.ts', "import 'pg-copy-streams';\n"],
    ['src/backend/lib/a.ts', "import '@tauri-apps/api/core';\n"],
    ['src/frontend/app/a.ts', "import '@tauri-apps/api';\n"],
    ['src/frontend/app/a.ts', "import '@domain/x';\n"],
    ['src/frontend/app/a.ts', "import 'node:fs';\n"],
    ['src/frontend/app/tauri-bridge.ts', "import 'node:fs';\n"],
    ['src/backend/main/a.ts', "import 'node:sqlite';\n"],
    ['src/backend/engine-host/a.mts', "import 'node:sqlite';\n"],
    ['src/backend/main/a.cts', "import 'better-sqlite3';\n"],
  ])('rejects %s importing %s', async (file, code) => {
    expect(await ruleIds(file, code)).toContain('no-restricted-imports');
  });

  it.each([
    ['src/backend/domain/a.ts', "import './b.ts';\nimport '@domain/c.ts';\n"],
    ['src/backend/plugins/pg/a.ts', "import 'pg';\nimport 'better-sqlite3';\n"],
    ['src/backend/infrastructure/a.ts', "import 'better-sqlite3';\nimport 'node:fs';\n"],
    ['src/backend/infrastructure/trace-store/a.ts', "import 'node:sqlite';\n"],
    ['src/backend/plugins/sqlite/a.mts', "import 'node:sqlite';\n"],
    ['src/frontend/app/tauri-bridge.ts', "import '@tauri-apps/api';\nimport '@shared/x';\n"],
    ['src/frontend/app/a.ts', "import '@shared/contracts/ipc';\n"],
    ['tests/integration/a.test.ts', "import 'pg';\n"],
  ])('allows %s importing %s', async (file, code) => {
    expect(await ruleIds(file, code)).not.toContain('no-restricted-imports');
  });
});

describe('ESLint clean code rules', () => {
  it('rejects more than three parameters', async () => {
    const code = 'export function f(a: number, b: number, c: number, d: number): number { return a + b + c + d; }\n';

    expect(await ruleIds('src/backend/domain/a.ts', code)).toContain('max-params');
  });

  it('rejects a function longer than 40 lines in src/ but not in tests/', async () => {
    const code = `export function f(): number {\n  let total = 0;\n${numberedLines(40)}\n  return total;\n}\n`;

    expect(await ruleIds('src/backend/domain/a.ts', code)).toContain('max-lines-per-function');
    expect(await ruleIds('tests/unit/a.test.ts', code)).not.toContain('max-lines-per-function');
  });

  it('rejects deep nesting and high complexity', async () => {
    const branches = Array.from(
      { length: 11 },
      (_, i) => `  if (x === ${String(i)}) { if (x > 0) { if (x < 9) { if (x !== 5) { y += 1; } } } }`,
    );
    const code = `export function f(x: number): number {\n  let y = 0;\n${branches.join('\n')}\n  return y;\n}\n`;

    const ids = await ruleIds('src/backend/application/a.ts', code);

    expect(ids).toEqual(expect.arrayContaining(['max-depth', 'complexity']));
  });

  it('rejects a file longer than 300 lines', async () => {
    const code = Array.from({ length: 301 }, (_, i) => `export const v${String(i)} = ${String(i)};`).join('\n');

    expect(await ruleIds('src/backend/domain/a.ts', `${code}\n`)).toContain('max-lines');
  });

  it('rejects console output, explicit any and compiler suppressions', async () => {
    const suppression = '// @ts-ign\u006Fre\nexport const a = 1;\n';

    expect(await ruleIds('src/backend/main/a.ts', 'console.error("x");\n')).toContain('no-console');
    expect(await ruleIds('src/backend/main/b.ts', 'export const a: any = 1;\n')).toContain(
      '@typescript-eslint/no-explicit-any',
    );
    expect(await ruleIds('src/backend/main/c.ts', suppression)).toContain('@typescript-eslint/ban-ts-comment');
  });

  it('rejects focused and disabled tests', async () => {
    const focused = "import { it } from 'vitest';\nit\u002Eonly('x', () => {});\n";
    const disabled = "import { it } from 'vitest';\nit\u002Eskip('x', () => {});\n";

    expect(await ruleIds('tests/unit/a.test.ts', focused)).toContain('vitest/no-focused-tests');
    expect(await ruleIds('tests/unit/b.test.ts', disabled)).toContain('vitest/no-disabled-tests');
  });

  it('accepts small, simple code', async () => {
    expect(
      await ruleIds('src/backend/domain/a.ts', 'export const add = (a: number, b: number): number => a + b;\n'),
    ).toEqual([]);
  });
});

describe('ESLint on Angular classes', () => {
  it('accepts an empty class with a decorator, like an Angular component', async () => {
    const component =
      "import { ChangeDetectionStrategy, Component } from '@angular/core';\n\n" +
      "@Component({ selector: 'dbm-x', changeDetection: ChangeDetectionStrategy.OnPush, template: '' })\n" +
      'export class X {}\n';

    expect(await ruleIds('src/frontend/app/x.ts', component)).toEqual([]);
  });

  it.each([
    ['an empty class', 'export class X {}\n'],
    ['a class with only static members', 'export class X {\n  static readonly y = 1;\n}\n'],
  ])('rejects %s without a decorator', async (_name, code) => {
    expect(await ruleIds('src/frontend/app/x.ts', code)).toContain('@typescript-eslint/no-extraneous-class');
  });
});

describe('ESLint ignores', () => {
  it.each([
    'documentation/x.ts',
    '.specify/x.js',
    'spikes/x.ts',
    'infra/x.ts',
    '.claude/worktrees/x/src/a.ts',
    '.angular/cache/22.3.2/dbmigrator/dev-server/vite/deps/core.js',
    'dist/backend/core.js',
  ])('does not lint %s', async (file) => {
    expect(await eslint.isPathIgnored(join(REPO_ROOT, file))).toBe(true);
  });
});
