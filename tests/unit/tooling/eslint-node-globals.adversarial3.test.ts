// Ronda 3 de test-breaker sobre los globales de Node en ESLint (001 T004): código legítimo de las capas sin Node que
// usa nombres como module, process, exports o global para sus propias variables, parámetros, campos y claves.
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

describe('ESLint on legitimate names that match a Node global', () => {
  it.each([
    ['src/backend/domain/a.ts', 'export const load = (module: string): string => module.trim();\n'],
    ['src/backend/domain/a.ts', 'export function step(process: { id: string }): string {\n  return process.id;\n}\n'],
    [
      'src/backend/domain/a.ts',
      'export class Run {\n  readonly process = 1;\n  read(): number {\n    return this.process;\n  }\n}\n',
    ],
    ['src/backend/application/a.ts', 'export const pick = ({ exports }: { exports: number }): number => exports;\n'],
    [
      'src/backend/shared/a.ts',
      "export const scope = { global: true, module: 'x' };\nexport const g = scope.global;\n",
    ],
    ['src/backend/shared/a.ts', 'export type Flags = { process: boolean; Buffer: number };\n'],
    ['src/frontend/app/a.ts', 'export const width = (): number => window.innerWidth + self.devicePixelRatio;\n'],
  ])('accepts %s with %j', async (file, code) => {
    expect(await nodeRules(file, code)).toEqual([]);
  });
});
