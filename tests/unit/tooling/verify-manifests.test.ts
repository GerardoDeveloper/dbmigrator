// find_manifests de scripts/dev/verify.sh (015 T022): qué package.json cuenta como parte del producto. Se corre la
// función real, recortada del script, sobre un árbol de prueba; no una copia a mano.
import { join } from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';

import { runBounded } from '../../support/bounded-spawn.ts';
import { makeTree, removeTrees, REPO_ROOT } from './fixture-tree.ts';

// bash por ruta absoluta: la imagen dev lo trae en /bin (no depende del PATH).
const BASH = '/bin/bash';
const VERIFY = join(REPO_ROOT, 'scripts/dev/verify.sh');
// Carga solo la definición de find_manifests (de su línea de inicio a la llave de cierre) y la llama.
const RUN_FIND = String.raw`source <(sed -n '/^find_manifests()/,/^}/p' "$1") && find_manifests package.json | sort`;

afterAll(removeTrees);

describe('verify.sh find_manifests', () => {
  it('keeps the product manifests and skips the Angular cache, the build output and dependencies', () => {
    const tree = makeTree({
      'package.json': '{}',
      'src/backend/drivers/x/package.json': '{}',
      '.angular/cache/22.3.2/dbmigrator/dev-server/vite/deps/package.json': '{}',
      'node_modules/a/package.json': '{}',
      'dist/backend/package.json': '{}',
      'spikes/s/package.json': '{}',
    });

    const run = runBounded(BASH, ['-c', RUN_FIND, 'find', VERIFY], { cwd: tree });

    expect(run.status).toBe(0);
    expect(run.stdout.trim().split('\n')).toEqual(['./package.json', './src/backend/drivers/x/package.json']);
  });
});

// find_rust_roots: solo la raíz de cada workspace, no sus miembros (cargo los revisa desde ahí con --workspace).
const RUN_RUST_ROOTS = String.raw`source <(sed -n '/^find_manifests()/,/^}/p;/^find_rust_roots()/,/^}/p' "$1") && find_rust_roots`;

describe('verify.sh find_rust_roots', () => {
  it('keeps the workspace root and a separate Cargo.toml, and skips members, spikes and targets', () => {
    const tree = makeTree({
      'src/backend/shell/Cargo.toml': '',
      'src/backend/shell/crates/frame/Cargo.toml': '',
      'src/backend/shell/app-crates/ui/Cargo.toml': '',
      'tools/other/Cargo.toml': '',
      'spikes/s/Cargo.toml': '',
      'src/backend/shell/target/package/x/Cargo.toml': '',
    });

    const run = runBounded(BASH, ['-c', RUN_RUST_ROOTS, 'find', VERIFY], { cwd: tree });

    expect(run.status).toBe(0);
    expect(run.stdout.trim().split('\n')).toEqual(['./src/backend/shell', './tools/other']);
  });

  it('prints nothing without Cargo.toml', () => {
    const run = runBounded(BASH, ['-c', RUN_RUST_ROOTS, 'find', VERIFY], { cwd: makeTree({ 'package.json': '{}' }) });

    expect(run.status).toBe(0);
    expect(run.stdout).toBe('');
  });
});
