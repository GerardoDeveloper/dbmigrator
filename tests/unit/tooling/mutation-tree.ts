// Árboles temporales para las pruebas adversariales de la mutación por capa (001 T034): el Makefile y los scripts
// reales de la mutación con un npm-run.sh falso que anota la capa recibida. Nunca se lanza Stryker ni Docker.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

import { runBounded } from '../../support/bounded-spawn.ts';
import { makeTree, REPO_ROOT, type ToolRun } from './fixture-tree.ts';

export const CODE = 'export const a = 1;\n';

// Anota la capa que recibió por DBM_MUTATION_LAYER («<sin capa>» si la variable no existe).
export const FAKE_NPM_RUN =
  '#!/usr/bin/env bash\nprintf \'%s\\n\' "$@" > "$(dirname "$0")/npm-run.args"\n' +
  'printf \'%s\' "${DBM_MUTATION_LAYER-<sin capa>}" > "$(dirname "$0")/npm-run.layer"\nexit 0\n';
// Lo que test-mutation.sh necesita para listar las capas, tal como está en el repositorio.
export const MUTATION_SCRIPTS = [
  'scripts/dev/test-mutation.sh',
  'scripts/dev/pending.sh',
  'scripts/mutation-layers.ts',
  'scripts/mutation-score/layers.ts',
  'scripts/quality-thresholds.ts',
];

/** Árbol con el Makefile y los scripts reales de la mutación, un npm-run.sh falso y código en lib y domain. */
export function mutationTree(): string {
  const root = makeTree({
    'scripts/dev/npm-run.sh': FAKE_NPM_RUN,
    'src/backend/lib/a.ts': CODE,
    'src/backend/domain/b.ts': CODE,
  });
  copyFileSync(join(REPO_ROOT, 'Makefile'), join(root, 'Makefile'));
  for (const file of MUTATION_SCRIPTS) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    copyFileSync(join(REPO_ROOT, file), join(root, file));
  }
  return root;
}

/** Entorno mínimo para los hijos: PATH y lo que se agregue. */
export function envWith(extra: Readonly<Record<string, string>>): NodeJS.ProcessEnv {
  return { PATH: process.env['PATH'], HOME: process.env['HOME'], ...extra };
}

/** Capa con la que terminó corriendo npm run test:mutation en el árbol. */
export function layerRun(root: string): string {
  return readFileSync(join(root, 'scripts/dev/npm-run.layer'), 'utf8');
}

/** Corre mutation-score.ts en `root` sobre su report.json, con el entorno dado. */
export function score(root: string, env: Readonly<Record<string, string>>): ToolRun {
  const args = [resolve(REPO_ROOT, 'scripts/mutation-score.ts'), join(root, 'report.json')];
  const result = runBounded(process.execPath, args, { cwd: root, env: envWith(env) });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

/** Árbol de mutationTree con `path` además de lib y domain, y un reporte con todos sus mutantes muertos. */
export function unownedTree(path: string): string {
  const root = mutationTree();
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), CODE);
  const killed = { mutants: [{ status: 'Killed' }] };
  const files = { 'src/backend/lib/a.ts': killed, 'src/backend/domain/b.ts': killed, [path]: killed };
  writeFileSync(join(root, 'report.json'), JSON.stringify({ files }));
  return root;
}
