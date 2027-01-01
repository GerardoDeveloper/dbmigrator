// `make test-mutation` por lenguaje (001 T034, 015 T010) y la matriz del trabajo nocturno que lo usa. El script corre en
// una copia en un árbol temporal, con un npm-run.sh falso que solo anota sus argumentos: así se ve a dónde va cada
// lenguaje y cada capa sin lanzar Stryker, que tarda minutos. La lista de capas es la real (scripts/mutation-layers.ts,
// copiado con lo que importa), sobre el src/ del árbol temporal.
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { runBounded } from '../../support/bounded-spawn.ts';
import { makeTree, removeTrees, REPO_ROOT } from './fixture-tree.ts';

afterEach(removeTrees);

// Anota sus argumentos y, aparte, la capa que recibió por DBM_MUTATION_LAYER.
const FAKE_NPM_RUN =
  '#!/usr/bin/env bash\nprintf \'%s\\n\' "$@" > "$(dirname "$0")/npm-run.args"\n' +
  'printf \'%s\' "${DBM_MUTATION_LAYER-<sin capa>}" > "$(dirname "$0")/npm-run.layer"\nexit 0\n';
// Lo que test-mutation.sh necesita para listar las capas, tal como está en el repositorio.
const MUTATION_SCRIPTS = [
  'scripts/dev/test-mutation.sh',
  'scripts/dev/pending.sh',
  'scripts/mutation-layers.ts',
  'scripts/mutation-score/layers.ts',
  'scripts/quality-thresholds.ts',
  'scripts/tooling/files.ts',
];
// src/ del árbol de prueba: código en domain y lib; plugins solo con declaraciones y pruebas, que Stryker no muta.
const SOURCES = {
  'src/backend/domain/a.ts': 'export const a = 1;\n',
  'src/backend/lib/b/b.ts': 'export const b = 1;\n',
  'src/backend/plugins/p.d.ts': 'export {};\n',
  'src/backend/plugins/p.spec.ts': 'export {};\n',
};

/** Copia al árbol `root` los scripts reales de la mutación que todavía no tiene. */
function copyScripts(root: string, except: Readonly<Record<string, string>> = {}): void {
  for (const file of MUTATION_SCRIPTS.filter((name) => except[name] === undefined)) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    copyFileSync(join(REPO_ROOT, file), join(root, file));
  }
}

/** Árbol con los scripts reales de la mutación, un npm-run.sh falso y `files`; devuelve la carpeta scripts/dev. */
function scriptsTree(files: Readonly<Record<string, string>> = SOURCES): string {
  const root = makeTree({ ...files, 'scripts/dev/npm-run.sh': FAKE_NPM_RUN });
  copyScripts(root);
  return join(root, 'scripts/dev');
}

/** Corre test-mutation.sh desde la raíz del árbol de `dir`, como lo hace make. */
function runTarget(dir: string, args: readonly string[]): ReturnType<typeof runBounded> {
  return runBounded('bash', [join(dir, 'test-mutation.sh'), ...args], { cwd: join(dir, '../..') });
}

describe('test-mutation.sh', () => {
  it.each([[[]], [['']], [['ts']]])('runs npm run test:mutation for TypeScript with arguments %j', (args) => {
    const dir = scriptsTree();

    const result = runTarget(dir, args);

    expect(result.status).toBe(0);
    expect(readFileSync(join(dir, 'npm-run.args'), 'utf8')).toBe('test:mutation\n');
    expect(readFileSync(join(dir, 'npm-run.layer'), 'utf8')).toBe('<sin capa>');
  });

  it.each([
    ['ts', 'lib'],
    ['', 'domain'],
  ])('runs the mutation of one layer with language %j and layer %s', (lang, layer) => {
    const dir = scriptsTree();

    const result = runTarget(dir, [lang, layer]);

    expect(result.status).toBe(0);
    expect(readFileSync(join(dir, 'npm-run.args'), 'utf8')).toBe('test:mutation\n');
    expect(readFileSync(join(dir, 'npm-run.layer'), 'utf8')).toBe(layer);
  });

  it.each(['renderer', 'LIB', 'lib main', 'lib;touch x', '--ready'])(
    'rejects the layer %j with exit code 2',
    (layer) => {
      const dir = scriptsTree();

      const result = runTarget(dir, ['ts', layer]);

      expect(result.status).toBe(2);
      expect(result.stderr).toContain('no es una capa con mutación');
      expect(existsSync(join(dir, 'npm-run.args'))).toBe(false);
    },
  );

  it.each(['go', 'java', 'rust', 'python'])('rejects a layer with the language %s with exit code 2', (lang) => {
    const dir = scriptsTree();

    const result = runTarget(dir, [lang, 'lib']);

    expect(result.status).toBe(2);
    expect(result.stderr).toContain('solo vale con LANG_TARGET=ts');
    expect(existsSync(join(dir, 'npm-run.args'))).toBe(false);
  });

  it('warns without running Stryker for a layer that has no mutable files', () => {
    const dir = scriptsTree();

    const result = runTarget(dir, ['ts', 'plugins']);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain('AVISO: la capa plugins no tiene archivos mutables todavía');
    expect(existsSync(join(dir, 'npm-run.args'))).toBe(false);
  });

  it.each([
    ['go', 'gremlins'],
    ['java', 'PIT'],
    ['rust', 'cargo-mutants'],
  ])('fails for %s naming the task that enables it, without running npm', (lang, tool) => {
    const dir = scriptsTree();

    const result = runTarget(dir, [lang]);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('015 T010');
    expect(result.stderr).toContain(tool);
    expect(existsSync(join(dir, 'npm-run.args'))).toBe(false);
  });

  it.each(['TS', 'python', 'ts go', '--ready=1'])('rejects the unknown language %j with exit code 2', (lang) => {
    const dir = scriptsTree();

    const result = runTarget(dir, [lang]);

    expect(result.status).toBe(2);
    expect(result.stderr).toContain('no es un lenguaje del proyecto');
    expect(existsSync(join(dir, 'npm-run.args'))).toBe(false);
  });

  it('lists one TypeScript job per layer with mutable files, in the order of quality-thresholds.ts', () => {
    const result = runTarget(scriptsTree(), ['--ready']);

    expect(result.status).toBe(0);
    expect(result.stdout).toBe('ts domain\nts lib\n');
  });

  it('lists no TypeScript job when no layer has mutable files', () => {
    const result = runTarget(scriptsTree({ 'src/backend/lib/README.md': '# lib\n' }), ['--ready']);

    expect(result.status).toBe(0);
    expect(result.stdout).toBe('');
  });

  it('fails --ready when the list of layers cannot be read, instead of printing an empty matrix', () => {
    const dir = scriptsTree();
    writeFileSync(join(dir, '../mutation-layers.ts'), 'process.exit(1);\n');

    expect(runTarget(dir, ['--ready']).status).not.toBe(0);
  });

  // Todo trabajo que --ready lista tiene que correr de verdad: si no, nightly lanzaría un trabajo que solo falla.
  it('never lists a job that still ends in pending.sh or in a warning', () => {
    const dir = scriptsTree();
    const ready = runTarget(dir, ['--ready']).stdout.trim().split('\n');

    for (const job of ready) {
      const [lang = '', layer = ''] = job.split(' ');
      expect(runTarget(dir, [lang, layer]).status).toBe(0);
      expect(readFileSync(join(dir, 'npm-run.layer'), 'utf8')).toBe(layer);
    }
  });

  it('is what make test-mutation runs inside the container, with LANG_TARGET and LAYER', () => {
    const makefile = readFileSync(join(REPO_ROOT, 'Makefile'), 'utf8');

    expect(makefile).toMatch(
      /^test-mutation:\n\t@bash scripts\/dev\/test-mutation\.sh "\$\(LANG_TARGET\)" "\$\(LAYER\)"$/m,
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

/** Corre el paso de detección en un árbol con los archivos dados y devuelve lo que escribió en GITHUB_OUTPUT. */
function detect(files: Readonly<Record<string, string>>): string {
  const root = makeTree({ ...files, 'detect.sh': detectScript(), 'out.txt': '' });
  copyScripts(root, files);
  chmodSync(join(root, 'detect.sh'), 0o755);
  const result = runBounded('bash', ['detect.sh'], {
    cwd: root,
    env: { PATH: process.env['PATH'], GITHUB_OUTPUT: join(root, 'out.txt') },
  });
  if (result.status !== 0) {
    throw new Error(`el paso de detección salió con ${String(result.status)}: ${result.stderr}`);
  }
  return readFileSync(join(root, 'out.txt'), 'utf8');
}

describe('nightly.yml mutation matrix', () => {
  const manifests = {
    ...SOURCES,
    Makefile: 'bench:\n\t@bash scripts/dev/pending.sh $@ "x"\n',
    'package.json': '{}\n',
    'src/backend/drivers/go/go.mod': 'module x\n',
    'src/backend/drivers/jvm/build.gradle.kts': '\n',
    'src/backend/shell/Cargo.toml': '[package]\n',
  };

  const ts = (layer: string): string => `{"lang":"ts","layer":"${layer}"}`;

  it('runs one TypeScript job per layer with code and skips the pending languages even if their manifest exists', () => {
    expect(detect(manifests)).toContain(`mutation-jobs=[${ts('domain')},${ts('lib')}]\n`);
  });

  it('does not run TypeScript without package.json', () => {
    const rest = Object.fromEntries(Object.entries(manifests).filter(([file]) => file !== 'package.json'));

    expect(detect(rest)).toContain('mutation-jobs=[]\n');
  });

  it('adds a whole language, without a layer, once test-mutation.sh lists it as ready', () => {
    const ready = '#!/usr/bin/env bash\n[ "$1" = --ready ] && printf "ts lib\\ngo\\n"\n';

    expect(detect({ ...manifests, 'scripts/dev/test-mutation.sh': ready })).toContain(
      `mutation-jobs=[${ts('lib')},{"lang":"go","layer":""}]\n`,
    );
  });

  it('ignores a ready language without a known manifest', () => {
    const ready = '#!/usr/bin/env bash\n[ "$1" = --ready ] && printf "ts lib\\ncobol x\\n"\n';

    expect(detect({ ...manifests, 'scripts/dev/test-mutation.sh': ready })).toContain(`mutation-jobs=[${ts('lib')}]\n`);
  });

  it('passes each job of the matrix to make as LANG_TARGET and LAYER', () => {
    const workflow = readFileSync(join(REPO_ROOT, '.github/workflows/nightly.yml'), 'utf8');

    expect(workflow).toContain('include: ${{ fromJSON(needs.detect.outputs.mutation-jobs) }}');
    expect(workflow).toContain('LAYER: ${{ matrix.layer }}');
    expect(workflow).toContain('run: make test-mutation LANG_TARGET="$LANG_TARGET" LAYER="$LAYER"');
  });
});
