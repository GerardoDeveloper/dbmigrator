// ESLint ante escrituras a stdout en src/ (012 FR-005 (a), T003): stdout de core y engine es solo del protocolo.
// no-console ya cubre console; esta regla cubre process.stdout, que no-console no ve. Las herramientas de scripts/ y
// las pruebas siguen escribiendo en stdout.
import { join } from 'node:path';

import { ESLint } from 'eslint';
import tseslint from 'typescript-eslint';
import { describe, expect, it } from 'vitest';

import { REPO_ROOT } from './fixture-tree.ts';

const eslint = new ESLint({ cwd: REPO_ROOT, overrideConfig: [tseslint.configs.disableTypeChecked] });
const STDOUT_RULES: ReadonlySet<string> = new Set(['no-restricted-properties', 'no-console']);

async function stdoutRules(file: string, code: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath: join(REPO_ROOT, file) });
  return (result?.messages ?? []).map((message) => message.ruleId ?? 'fatal').filter((rule) => STDOUT_RULES.has(rule));
}

describe('ESLint on protocol stdout', () => {
  it.each([
    ['src/backend/main/a.ts', "process.stdout.write('x');\n"],
    ['src/backend/engine-host/a.ts', 'export const out = process.stdout;\n'],
    ['src/backend/infrastructure/system/a.ts', 'const { stdout } = process;\nstdout.write("x");\n'],
    ['src/backend/lib/a/a.ts', "process.stdout.write('x');\n"],
    ['src/backend/main/a.ts', "console.log('x');\n"],
    ['src/backend/shared/a.ts', 'export const out = process.stdout;\n'],
  ])('rejects %s with %j', async (file, code) => {
    expect(await stdoutRules(file, code)).not.toEqual([]);
  });

  it.each([
    ['src/backend/main/a.ts', "process.stderr.write('x');\n"],
    ['src/backend/main/a.ts', 'export const owner = { stdout: 1 };\nexport const n = owner.stdout;\n'],
    ['src/backend/infrastructure/system/a.ts', 'export const read = (p: { stdout: number }): number => p.stdout;\n'],
    ['scripts/a.ts', "process.stdout.write('x');\n"],
  ])('accepts %s with %j', async (file, code) => {
    expect(await stdoutRules(file, code)).toEqual([]);
  });
});
