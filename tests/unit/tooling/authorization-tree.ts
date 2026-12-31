// Árbol temporal para las pruebas de NC-001.9 (001 T059): una copia de src/backend y de los tsconfig del repositorio
// (los puertos reales) con node_modules enlazado, para que el compilador resuelva los fixtures igual que en el repo.
import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { REPO_ROOT } from './fixture-tree.ts';

const created: string[] = [];

export function makeAuthorizationTree(files: Readonly<Record<string, string>>): string {
  const root = mkdtempSync(join(tmpdir(), 'dbm-authorization-'));
  created.push(root);
  cpSync(join(REPO_ROOT, 'src/backend'), join(root, 'src/backend'), { recursive: true });
  for (const config of ['tsconfig.base.json', 'tsconfig.node.json']) {
    cpSync(join(REPO_ROOT, config), join(root, config));
  }
  symlinkSync(join(REPO_ROOT, 'node_modules'), join(root, 'node_modules'), 'dir');
  for (const [relativePath, content] of Object.entries(files)) {
    const target = join(root, relativePath);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content);
  }
  return root;
}

export function removeAuthorizationTrees(): void {
  for (const root of created.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
}

// Línea (desde 1) de la primera aparición de `text` en `content`.
export function lineOf(content: string, text: string): number {
  const index = content.indexOf(text);
  if (index < 0) {
    throw new Error(`lineOf: no aparece «${text}»`);
  }
  return content.slice(0, index).split('\n').length;
}
