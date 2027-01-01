// Pruebas adversariales de `make test-mutation` (001 T034, 015 T010), de test-breaker: valores de LANG_TARGET que el
// Makefile pega sin comillas en una receta o en la línea de `docker compose`, un LANG_TARGET que coincide con la opción
// `--ready` y un test-mutation.sh roto que deja al trabajo nocturno sin mutación y en verde. Todo corre en un árbol
// temporal con un `docker` y un npm-run.sh falsos que solo anotan sus argumentos: nunca se lanza Docker ni Stryker.
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { runBounded } from '../../support/bounded-spawn.ts';
import { makeTree, removeTrees, REPO_ROOT } from './fixture-tree.ts';

afterEach(removeTrees);

const FAKE_NPM_RUN = '#!/usr/bin/env bash\nprintf \'%s\\n\' "$@" > "$(dirname "$0")/npm-run.args"\nexit 0\n';
// Un `docker` falso: anota un argumento por línea, para ver cómo llegó cada uno.
const FAKE_DOCKER = '#!/usr/bin/env bash\nprintf \'%s\\n\' "$@" > "$(dirname "$0")/../docker.args"\nexit 0\n';

// Los scripts reales de la mutación: test-mutation.sh y la lista de capas con lo que importa.
const MUTATION_SCRIPTS = [
  'scripts/dev/test-mutation.sh',
  'scripts/dev/pending.sh',
  'scripts/mutation-layers.ts',
  'scripts/mutation-score/layers.ts',
  'scripts/quality-thresholds.ts',
  'scripts/tooling/files.ts',
];

/** Árbol con el Makefile y los scripts reales de la mutación, un npm-run.sh falso y un `docker` falso en `bin/`. */
function makeTreeWithMake(): string {
  const root = makeTree({
    'scripts/dev/npm-run.sh': FAKE_NPM_RUN,
    'bin/docker': FAKE_DOCKER,
    'src/backend/lib/a.ts': 'export const a = 1;\n',
  });
  chmodSync(join(root, 'bin/docker'), 0o755);
  copyFileSync(join(REPO_ROOT, 'Makefile'), join(root, 'Makefile'));
  for (const file of MUTATION_SCRIPTS) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    copyFileSync(join(REPO_ROOT, file), join(root, file));
  }
  return root;
}

/** Dónde corre make y con qué LAYER (sin `layer`, make no recibe la variable). */
interface MakeOptions {
  readonly inContainer: boolean;
  readonly layer?: string;
}

/** Corre `make test-mutation LANG_TARGET=<valor> [LAYER=<capa>]` en el árbol, adentro o afuera del contenedor. */
function make(root: string, langTarget: string, { inContainer, layer }: MakeOptions): ReturnType<typeof runBounded> {
  const env: Record<string, string | undefined> = { PATH: `${join(root, 'bin')}:${process.env['PATH'] ?? ''}` };
  if (inContainer) {
    env['DBM_IN_CONTAINER'] = '1';
  }
  const args = ['--no-print-directory', 'test-mutation', `LANG_TARGET=${langTarget}`];
  return runBounded('make', layer === undefined ? args : [...args, `LAYER=${layer}`], { cwd: root, env });
}

describe('make test-mutation with odd LANG_TARGET values', () => {
  it('does not pass as a mutation run when LANG_TARGET is --ready', () => {
    const root = makeTreeWithMake();

    const result = make(root, '--ready', { inContainer: true });

    // O corre la mutación, o falla: nunca sale 0 sin haber corrido nada.
    const ran = existsSync(join(root, 'scripts/dev/npm-run.args'));
    expect(ran || result.status !== 0).toBe(true);
  });

  it('does not run a command hidden in LANG_TARGET inside the container', () => {
    const root = makeTreeWithMake();

    make(root, 'ts"; touch injected; echo "', { inContainer: true });

    expect(existsSync(join(root, 'injected'))).toBe(false);
  });

  it('does not run a command hidden in LANG_TARGET on the host', () => {
    const root = makeTreeWithMake();

    make(root, 'ts; touch injected', { inContainer: false });

    expect(existsSync(join(root, 'injected'))).toBe(false);
  });

  it('forwards a LANG_TARGET with a space to the container as one value, not as a second make target', () => {
    const root = makeTreeWithMake();

    make(root, 'ts verify', { inContainer: false });

    const args = readFileSync(join(root, 'docker.args'), 'utf8').split('\n');
    expect(args).toContain('LANG_TARGET=ts verify');
    expect(args).not.toContain('verify');
  });

  it('forwards a plain LANG_TARGET to the container (control)', () => {
    const root = makeTreeWithMake();

    const result = make(root, 'go', { inContainer: false });

    expect(result.status).toBe(0);
    expect(readFileSync(join(root, 'docker.args'), 'utf8').split('\n')).toEqual(
      expect.arrayContaining(['make', 'test-mutation', 'LANG_TARGET=go']),
    );
  });
});

describe('make test-mutation with odd LAYER values', () => {
  it.each([
    'lib"; touch injected; echo "',
    // Sin espacios: no lo frena la regla de «una sola palabra», solo la lista de capas.
    'lib";touch${IFS}injected;echo"',
    '$(shell touch injected)',
    "lib'; touch injected; echo '",
    'lib main',
    '--ready',
    'renderer',
  ])('rejects the layer %j inside the container with exit code 2, before running anything', (layer) => {
    const root = makeTreeWithMake();

    const result = make(root, 'ts', { inContainer: true, layer });

    expect(result.status).toBe(2);
    expect(existsSync(join(root, 'injected'))).toBe(false);
    expect(existsSync(join(root, 'scripts/dev/npm-run.args'))).toBe(false);
  });

  it.each(['go', 'java', 'rust'])('rejects LAYER with LANG_TARGET=%s inside the container with exit code 2', (lang) => {
    const root = makeTreeWithMake();

    const result = make(root, lang, { inContainer: true, layer: 'lib' });

    expect(result.status).toBe(2);
    expect(result.stderr).toContain('LAYER solo vale con LANG_TARGET=ts');
  });

  it('runs one layer inside the container (control)', () => {
    const root = makeTreeWithMake();

    const result = make(root, 'ts', { inContainer: true, layer: 'lib' });

    expect(result.status).toBe(0);
    expect(readFileSync(join(root, 'scripts/dev/npm-run.args'), 'utf8')).toBe('test:mutation\n');
  });

  it('does not run a command hidden in LAYER on the host and forwards it as one value', () => {
    const root = makeTreeWithMake();

    make(root, 'ts', { inContainer: false, layer: 'lib; touch injected' });
    make(root, 'ts', { inContainer: false, layer: 'lib verify' });

    expect(existsSync(join(root, 'injected'))).toBe(false);
    const args = readFileSync(join(root, 'docker.args'), 'utf8').split('\n');
    expect(args).toContain('LAYER=lib verify');
    expect(args).not.toContain('verify');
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
    expect(result.status === 0 && readFileSync(join(root, 'out.txt'), 'utf8').includes('mutation-jobs=[]')).toBe(false);
  });
});
