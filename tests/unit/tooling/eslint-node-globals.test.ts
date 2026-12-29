// ESLint ante Node sin import (001 T004, devolución 2, M3): los globales de Node y process.getBuiltinModule no pasan
// por ningún import, así que §4.2 los controla aparte. En domain, application, shared y el renderer ningún global de
// Node; en todo src/, ningún módulo tomado con getBuiltinModule. Las capas que pueden usar Node siguen usándolo.
import { join } from 'node:path';

import { ESLint } from 'eslint';
import tseslint from 'typescript-eslint';
import { describe, expect, it } from 'vitest';

import { REPO_ROOT } from './fixture-tree.ts';

const eslint = new ESLint({ cwd: REPO_ROOT, overrideConfig: [tseslint.configs.disableTypeChecked] });
const NODE_RULES: ReadonlySet<string> = new Set(['no-restricted-globals', 'no-restricted-properties']);

async function nodeRules(file: string, code: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath: join(REPO_ROOT, file) });
  return (result?.messages ?? []).map((message) => message.ruleId ?? 'fatal').filter((rule) => NODE_RULES.has(rule));
}

describe('ESLint on Node globals without an import', () => {
  it.each([
    ['src/backend/domain/a.ts', "export const fs: unknown = process.getBuiltinModule('node:fs');\n"],
    ['src/backend/domain/a.ts', "export const b = Buffer.from('x');\n"],
    ['src/backend/domain/a.ts', 'export const dir = __dirname;\n'],
    ['src/backend/application/a.ts', "export const fs: unknown = require('fs');\n"],
    ['src/backend/application/a.ts', 'export const env = process.env;\n'],
    ['src/backend/application/a.ts', 'export const env = globalThis.process.env;\n'],
    ['src/backend/shared/a.ts', "export const env = globalThis['process'].env;\n"],
    ['src/backend/shared/a.ts', 'export const g: unknown = global;\n'],
    ['src/backend/shared/a.ts', 'setImmediate(() => undefined);\n'],
    ['src/frontend/app/a.ts', 'export const env = process.env;\n'],
    ['src/frontend/app/a.ts', 'export const b: unknown = window.Buffer;\n'],
    ['src/backend/infrastructure/a.ts', "export const fs: unknown = process.getBuiltinModule('node:fs');\n"],
    ['src/backend/main/a.mts', "export const fs: unknown = process.getBuiltinModule('fs');\n"],
  ])('rejects %s with %j', async (file, code) => {
    expect(await nodeRules(file, code)).not.toEqual([]);
  });

  it.each([
    ['src/backend/infrastructure/a.ts', 'export const env = process.env;\n'],
    ['src/backend/main/a.ts', "export const b = Buffer.from('x');\n"],
    ['src/backend/engine-host/a.ts', 'setImmediate(() => undefined);\n'],
    ['src/backend/domain/a.ts', 'export const process = (rows: number): number => rows;\nprocess(1);\n'],
    ['src/backend/application/a.ts', 'export const timer = setTimeout(() => undefined, 0);\n'],
  ])('accepts %s with %j', async (file, code) => {
    expect(await nodeRules(file, code)).toEqual([]);
  });
});
