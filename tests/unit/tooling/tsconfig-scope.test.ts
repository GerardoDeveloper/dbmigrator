// Alcance de las opciones de Node con type stripping (revisión I3): erasableSyntaxOnly y allowImportingTsExtensions
// rigen solo en tsconfig.tooling.json, donde Node corre los .ts de scripts/ sin compilar. El producto
// (tsconfig.node.json y tsconfig.web.json) no las hereda de tsconfig.base.json: ninguna spec se las pide.
import { copyFileSync, readFileSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { makeTree, removeTrees, REPO_ROOT, runNode } from './fixture-tree.ts';

const CONFIGS = ['tsconfig.base.json', 'tsconfig.node.json', 'tsconfig.tooling.json'];
// Un enum no es borrable: Node con type stripping no lo corre, y erasableSyntaxOnly lo marca con TS1294.
const ENUM = 'export enum Mode {\n  Read,\n}\n';
// Importar con extensión .ts sin allowImportingTsExtensions da TS5097.
const TS_IMPORT = "import { one } from './one.ts';\n\nexport const two = one + 1;\n";
const ONE = 'export const one = 1;\n';

afterEach(removeTrees);

function treeWith(files: Readonly<Record<string, string>>): string {
  const root = makeTree(files);
  for (const config of CONFIGS) {
    copyFileSync(join(REPO_ROOT, config), join(root, config));
  }
  // types: ["node"] resuelve @types/node desde el node_modules del repositorio.
  symlinkSync(join(REPO_ROOT, 'node_modules'), join(root, 'node_modules'), 'dir');
  return root;
}

describe('erasableSyntaxOnly', () => {
  it('rejects non-erasable syntax in scripts/', () => {
    const run = runNode('scripts/typecheck.ts', ['tsconfig.tooling.json'], treeWith({ 'scripts/mode.ts': ENUM }));

    expect(run.status).toBe(1);
    expect(run.stdout).toContain('TS1294');
  });

  it('accepts it in the product', () => {
    const run = runNode(
      'scripts/typecheck.ts',
      ['tsconfig.node.json'],
      treeWith({ 'src/backend/domain/mode.ts': ENUM }),
    );

    expect(run.stdout).not.toContain('AVISO');
    expect(run.stdout).not.toContain('TS1294');
    expect(run.status).toBe(0);
  });
});

describe('allowImportingTsExtensions', () => {
  it('accepts .ts imports in scripts/', () => {
    const root = treeWith({ 'scripts/one.ts': ONE, 'scripts/two.ts': TS_IMPORT });

    expect(runNode('scripts/typecheck.ts', ['tsconfig.tooling.json'], root).status).toBe(0);
  });

  it('rejects them in the product', () => {
    const root = treeWith({ 'src/backend/domain/one.ts': ONE, 'src/backend/domain/two.ts': TS_IMPORT });
    const run = runNode('scripts/typecheck.ts', ['tsconfig.node.json'], root);

    expect(run.status).toBe(1);
    expect(run.stdout).toContain('TS5097');
  });
});

describe('tsconfig.base.json', () => {
  it('leaves both options to the tooling config', () => {
    const base = JSON.parse(readFileSync(join(REPO_ROOT, 'tsconfig.base.json'), 'utf8')) as {
      compilerOptions: Record<string, unknown>;
    };

    expect(base.compilerOptions).not.toHaveProperty('erasableSyntaxOnly');
    expect(base.compilerOptions).not.toHaveProperty('allowImportingTsExtensions');
  });
});
