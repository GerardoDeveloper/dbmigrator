// dependency-cruiser y los modelos de tla-ts (015 T034, FR-043): un modelo de src/backend/tla-tsTest/ es autocontenido
// (no importa ni la app, ni Node, ni un paquete npm, con ninguna forma de import) y ningún archivo de src/ lo importa.
// Árbol temporal y una sola corrida de depcruise con la configuración real.
import { copyFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { makeTree, removeTrees, REPO_ROOT, runNode } from './fixture-tree.ts';

interface Violation {
  readonly from: string;
  readonly rule: { readonly name: string };
}

const DEPCRUISE = join(REPO_ROOT, 'node_modules/dependency-cruiser/bin/dependency-cruiser.mjs');
const MODELS = 'src/backend/tla-tsTest';
const TARGET = 'export const target = 1;\nexport interface Target { readonly x: number }\n';
const MODEL = 'let n = 0;\nexport const step = (): void => {\n  n += 1;\n};\n';

// Archivo -> regla que tiene que saltar (undefined: ninguna).
const CASES: Readonly<Record<string, readonly [string, string | undefined]>> = {
  [`${MODELS}/imports-domain.tla.ts`]: ["import '../domain/target.ts';\n", 'tla-models-import-nothing'],
  [`${MODELS}/imports-alias.tla.ts`]: ["import '@lib/target.ts';\n", 'tla-models-import-nothing'],
  [`${MODELS}/imports-type.tla.ts`]: [
    "import type { Target } from '../domain/target.ts';\nexport type T = Target;\n",
    'tla-models-import-nothing',
  ],
  [`${MODELS}/imports-dynamic.tla.ts`]: [
    "export const load = () => import('../domain/target.ts');\n",
    'tla-models-import-nothing',
  ],
  [`${MODELS}/imports-node.tla.ts`]: ["import 'node:fs';\n", 'tla-models-import-nothing'],
  [`${MODELS}/imports-npm.tla.ts`]: ["import 'zod';\n", 'tla-models-import-nothing'],
  [`${MODELS}/imports-model.tla.ts`]: ["import './fixtures/model.tla.ts';\n", 'tla-models-import-nothing'],
  ['src/backend/domain/imports-model.ts']: [
    "import '../tla-tsTest/fixtures/model.tla.ts';\n",
    'nothing-imports-tla-models',
  ],
  ['src/backend/lib/imports-model.ts']: [
    "export const load = () => import('../tla-tsTest/fixtures/model.tla.ts');\n",
    'nothing-imports-tla-models',
  ],
  // Control positivo: un modelo sin imports, como los fixtures reales.
  [`${MODELS}/fixtures/model.tla.ts`]: [MODEL, undefined],
};

let violations: readonly Violation[] = [];

beforeAll(() => {
  const files: Record<string, string> = {
    'src/backend/domain/target.ts': TARGET,
    'src/backend/lib/target.ts': TARGET,
  };
  for (const [file, [content]] of Object.entries(CASES)) {
    files[file] = content;
  }
  const root = makeTree(files);
  copyFileSync(join(REPO_ROOT, 'tsconfig.base.json'), join(root, 'tsconfig.base.json'));
  const config = join(REPO_ROOT, '.dependency-cruiser.cjs');
  const run = runNode(DEPCRUISE, ['src', '--config', config, '--output-type', 'json'], root);
  violations = (JSON.parse(run.stdout) as { summary: { violations: Violation[] } }).summary.violations;
});

afterAll(removeTrees);

const rulesFrom = (file: string): string[] => violations.filter((v) => v.from === file).map((v) => v.rule.name);
const entries = Object.entries(CASES).map(([file, [, rule]]) => ({ file, rule }));

describe('dependency-cruiser keeps the tla-ts models self-contained (FR-043)', () => {
  it.each(entries.filter((c) => c.rule !== undefined))('rejects $file with $rule', ({ file, rule }) => {
    expect(rulesFrom(file)).toContain(rule);
  });

  it.each(entries.filter((c) => c.rule === undefined))('allows $file', ({ file }) => {
    expect(rulesFrom(file)).toEqual([]);
  });
});
