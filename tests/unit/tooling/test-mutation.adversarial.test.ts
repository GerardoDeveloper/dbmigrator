// Pruebas adversariales de `make test-mutation` (001 T034, 015 T010), de test-breaker: valores de LANG_TARGET que el
// Makefile pega sin comillas en una receta o en la línea de `docker compose`, un LANG_TARGET que coincide con la opción
// `--ready` y un test-mutation.sh roto que deja al trabajo nocturno sin mutación y en verde. Todo corre en un árbol
// temporal con un `docker` y un npm-run.sh falsos que solo anotan sus argumentos: nunca se lanza Docker ni Stryker.
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { runBounded } from '../../support/bounded-spawn.ts';
import { makeTree, removeTrees, REPO_ROOT } from './fixture-tree.ts';

afterEach(removeTrees);

const FAKE_NPM_RUN = '#!/usr/bin/env bash\nprintf \'%s\\n\' "$@" > "$(dirname "$0")/npm-run.args"\nexit 0\n';
// Un `docker` falso: anota un argumento por línea, para ver cómo llegó cada uno.
const FAKE_DOCKER = '#!/usr/bin/env bash\nprintf \'%s\\n\' "$@" > "$(dirname "$0")/../docker.args"\nexit 0\n';

/** Árbol con el Makefile y los scripts reales de la mutación, un npm-run.sh falso y un `docker` falso en `bin/`. */
function makeTreeWithMake(): string {
  const root = makeTree({ 'scripts/dev/npm-run.sh': FAKE_NPM_RUN, 'bin/docker': FAKE_DOCKER });
  chmodSync(join(root, 'bin/docker'), 0o755);
  copyFileSync(join(REPO_ROOT, 'Makefile'), join(root, 'Makefile'));
  for (const name of ['test-mutation.sh', 'pending.sh']) {
    copyFileSync(join(REPO_ROOT, 'scripts/dev', name), join(root, 'scripts/dev', name));
  }
  return root;
}

/** Corre `make test-mutation LANG_TARGET=<valor>` en el árbol, adentro o afuera del contenedor. */
function make(root: string, langTarget: string, inContainer: boolean): ReturnType<typeof runBounded> {
  const env: Record<string, string | undefined> = { PATH: `${join(root, 'bin')}:${process.env['PATH'] ?? ''}` };
  if (inContainer) {
    env['DBM_IN_CONTAINER'] = '1';
  }
  return runBounded('make', ['--no-print-directory', 'test-mutation', `LANG_TARGET=${langTarget}`], { cwd: root, env });
}

describe('make test-mutation with odd LANG_TARGET values', () => {
  it('does not pass as a mutation run when LANG_TARGET is --ready', () => {
    const root = makeTreeWithMake();

    const result = make(root, '--ready', true);

    // O corre la mutación, o falla: nunca sale 0 sin haber corrido nada.
    const ran = existsSync(join(root, 'scripts/dev/npm-run.args'));
    expect(ran || result.status !== 0).toBe(true);
  });

  it('does not run a command hidden in LANG_TARGET inside the container', () => {
    const root = makeTreeWithMake();

    make(root, 'ts"; touch injected; echo "', true);

    expect(existsSync(join(root, 'injected'))).toBe(false);
  });

  it('does not run a command hidden in LANG_TARGET on the host', () => {
    const root = makeTreeWithMake();

    make(root, 'ts; touch injected', false);

    expect(existsSync(join(root, 'injected'))).toBe(false);
  });

  it('forwards a LANG_TARGET with a space to the container as one value, not as a second make target', () => {
    const root = makeTreeWithMake();

    make(root, 'ts verify', false);

    const args = readFileSync(join(root, 'docker.args'), 'utf8').split('\n');
    expect(args).toContain('LANG_TARGET=ts verify');
    expect(args).not.toContain('verify');
  });

  it('forwards a plain LANG_TARGET to the container (control)', () => {
    const root = makeTreeWithMake();

    const result = make(root, 'go', false);

    expect(result.status).toBe(0);
    expect(readFileSync(join(root, 'docker.args'), 'utf8').split('\n')).toEqual(
      expect.arrayContaining(['make', 'test-mutation', 'LANG_TARGET=go']),
    );
  });
});

/** Extrae el bloque `run: |` del paso `check` del trabajo `detect` de nightly.yml, sin la sangría. */
function detectScript(): string {
  const lines = readFileSync(join(REPO_ROOT, '.github/workflows/nightly.yml'), 'utf8').split('\n');
  const start = lines.findIndex((line) => line.trim() === '- id: check');
  const runLine = lines.findIndex((line, index) => index > start && line.trim() === 'run: |');
  const indent = ' '.repeat((lines[runLine + 1] ?? '').search(/\S/));
  const body: string[] = [];
  for (const line of lines.slice(runLine + 1)) {
    if (line.trim() !== '' && !line.startsWith(indent)) {
      break;
    }
    body.push(line.slice(indent.length));
  }
  return body.join('\n');
}

describe('nightly.yml detect step with a broken test-mutation.sh', () => {
  it('fails instead of dropping TypeScript from the matrix when --ready itself fails', () => {
    // Un error de sintaxis o un `set -u` que corta antes del printf: --ready sale 1 sin listar nada.
    const broken = '#!/usr/bin/env bash\necho "test-mutation.sh: línea 3: error de sintaxis" >&2\nexit 1\n';
    const root = makeTree({
      'detect.sh': detectScript(),
      'out.txt': '',
      Makefile: 'bench:\n\t@bash scripts/dev/pending.sh $@ "x"\n',
      'package.json': '{}\n',
      'scripts/dev/test-mutation.sh': broken,
    });
    mkdirSync(join(root, 'scripts/dev'), { recursive: true });
    copyFileSync(join(REPO_ROOT, 'scripts/dev/pending.sh'), join(root, 'scripts/dev/pending.sh'));
    writeFileSync(join(root, 'out.txt'), '');

    const result = runBounded('bash', ['detect.sh'], {
      cwd: root,
      env: { PATH: process.env['PATH'], GITHUB_OUTPUT: join(root, 'out.txt') },
    });

    // El lado seguro: el paso falla y se ve; una matriz vacía dejaría la mutación nocturna apagada y en verde.
    expect(result.status === 0 && readFileSync(join(root, 'out.txt'), 'utf8').includes('mutation-langs=[]')).toBe(
      false,
    );
  });
});
