// find_manifests de scripts/dev/verify.sh (015 T022): qué package.json cuenta como parte del producto. Se corre la
// función real, recortada del script, sobre un árbol de prueba; no una copia a mano.
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';

import { makeTree, removeTrees, REPO_ROOT } from './fixture-tree.ts';

// bash por ruta absoluta: la imagen dev lo trae en /bin (no depende del PATH).
const BASH = '/bin/bash';
const VERIFY = join(REPO_ROOT, 'scripts/dev/verify.sh');
// Carga solo la definición de find_manifests (de su línea de inicio a la llave de cierre) y la llama.
const RUN_FIND = String.raw`source <(sed -n '/^find_manifests()/,/^}/p' "$1") && find_manifests package.json | sort`;

afterAll(removeTrees);

describe('verify.sh find_manifests', () => {
  it('keeps the product manifests and skips the Angular cache and dependencies', () => {
    const tree = makeTree({
      'package.json': '{}',
      'src/backend/drivers/x/package.json': '{}',
      '.angular/cache/22.3.2/dbmigrator/dev-server/vite/deps/package.json': '{}',
      'node_modules/a/package.json': '{}',
      'spikes/s/package.json': '{}',
    });

    const run = spawnSync(BASH, ['-c', RUN_FIND, 'find', VERIFY], { cwd: tree, encoding: 'utf8' });

    expect(run.status).toBe(0);
    expect(run.stdout.trim().split('\n')).toEqual(['./package.json', './src/backend/drivers/x/package.json']);
  });
});
