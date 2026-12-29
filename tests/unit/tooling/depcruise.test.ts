// dependency-cruiser (001 T005, quickstart escenario 2): cada arista de la matriz de §4.2, permitida y prohibida,
// sobre un árbol temporal con la configuración real del repositorio. Una sola corrida de depcruise para todas.
import { copyFileSync } from 'node:fs';
import { join, posix } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { EDGES, type Edge } from './depcruise-edges.ts';
import { makeTree, removeTrees, REPO_ROOT, runNode } from './fixture-tree.ts';

interface Violation {
  readonly from: string;
  readonly rule: { readonly name: string };
}

// dependency-cruiser no exporta package.json ni su binario como subrutas: se usa la ruta instalada de node_modules.
const DEPCRUISE = join(REPO_ROOT, 'node_modules/dependency-cruiser/bin/dependency-cruiser.mjs');
const TARGET_PREFIX = '@target/';

const edgeFile = (edge: Edge, index: number): string => `${edge.from}/edge-${String(index)}.ts`;

function specifier(edge: Edge, index: number): string {
  if (!edge.to.startsWith(TARGET_PREFIX)) {
    return edge.to;
  }
  const target = `${edge.to.slice(TARGET_PREFIX.length)}/target.ts`;
  const relative = posix.relative(posix.dirname(edgeFile(edge, index)), target);
  return relative.startsWith('.') ? relative : `./${relative}`;
}

function buildTree(): string {
  const files: Record<string, string> = {
    'src/backend/domain/cycle-a.ts': "import './cycle-b.ts';\nexport const a = 1;\n",
    'src/backend/domain/cycle-b.ts': "import './cycle-a.ts';\nexport const b = 1;\n",
  };
  EDGES.forEach((edge, index) => {
    files[edgeFile(edge, index)] = `import '${specifier(edge, index)}';\n`;
    if (edge.to.startsWith(TARGET_PREFIX)) {
      files[`${edge.to.slice(TARGET_PREFIX.length)}/target.ts`] = 'export const target = 1;\n';
    }
  });
  files['src/backend/domain/target.ts'] = 'export const target = 1;\n';
  files['src/backend/shared/target.ts'] = 'export const target = 1;\n';
  files['src/frontend/app/tauri-bridge.ts'] = "import '@tauri-apps/api';\n";
  const root = makeTree(files);
  copyFileSync(join(REPO_ROOT, 'tsconfig.base.json'), join(root, 'tsconfig.base.json'));
  return root;
}

let violations: readonly Violation[] = [];

beforeAll(() => {
  const root = buildTree();
  const config = join(REPO_ROOT, '.dependency-cruiser.cjs');
  const run = runNode(DEPCRUISE, ['src', '--config', config, '--output-type', 'json'], root);
  const output = JSON.parse(run.stdout) as { summary: { violations: Violation[] } };
  violations = output.summary.violations;
});

afterAll(removeTrees);

const rulesFrom = (file: string): string[] => violations.filter((v) => v.from === file).map((v) => v.rule.name);

describe('dependency-cruiser layer matrix', () => {
  const rows = EDGES.map((edge, index) => ({ ...edge, file: edgeFile(edge, index) }));

  it.each(rows.filter((row) => row.rule === undefined))('allows $from → $to', ({ file }) => {
    expect(rulesFrom(file)).toEqual([]);
  });

  it.each(rows.filter((row) => row.rule !== undefined))('rejects $from → $to with $rule', ({ file, rule }) => {
    expect(rulesFrom(file)).toContain(rule);
  });

  it('rejects cycles', () => {
    expect(rulesFrom('src/backend/domain/cycle-a.ts')).toContain('no-circular');
  });

  it('allows the Tauri API in tauri-bridge.ts only', () => {
    expect(rulesFrom('src/frontend/app/tauri-bridge.ts')).toEqual([]);
  });

  it('passes on this repository', () => {
    const run = runNode(DEPCRUISE, ['src', '--config', '.dependency-cruiser.cjs'], REPO_ROOT);

    expect(run.status).toBe(0);
  });
});
