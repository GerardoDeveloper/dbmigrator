// `make test-mutation` por lenguaje (001 T034, 015 T010) y la matriz del trabajo nocturno que lo usa. El script corre en
// una copia en un árbol temporal, con un npm-run.sh falso que solo anota sus argumentos: así se ve a dónde va cada
// lenguaje sin lanzar Stryker, que tarda minutos.
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { runBounded } from '../../support/bounded-spawn.ts';
import { makeTree, removeTrees, REPO_ROOT } from './fixture-tree.ts';

afterEach(removeTrees);

const FAKE_NPM_RUN = '#!/usr/bin/env bash\nprintf \'%s\\n\' "$@" > "$(dirname "$0")/npm-run.args"\nexit 0\n';

/** Copia test-mutation.sh y pending.sh reales junto a un npm-run.sh falso y devuelve la carpeta. */
function scriptsTree(): string {
  const root = makeTree({ 'scripts/dev/npm-run.sh': FAKE_NPM_RUN });
  for (const name of ['test-mutation.sh', 'pending.sh']) {
    copyFileSync(join(REPO_ROOT, 'scripts/dev', name), join(root, 'scripts/dev', name));
  }
  return join(root, 'scripts/dev');
}

function runTarget(dir: string, args: readonly string[]): ReturnType<typeof runBounded> {
  return runBounded('bash', [join(dir, 'test-mutation.sh'), ...args]);
}

describe('test-mutation.sh', () => {
  it.each([[[]], [['']], [['ts']]])('runs npm run test:mutation for TypeScript with arguments %j', (args) => {
    const dir = scriptsTree();

    const result = runTarget(dir, args);

    expect(result.status).toBe(0);
    expect(readFileSync(join(dir, 'npm-run.args'), 'utf8')).toBe('test:mutation\n');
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

  it('lists only the languages whose mutation already runs', () => {
    const result = runTarget(scriptsTree(), ['--ready']);

    expect(result.status).toBe(0);
    expect(result.stdout).toBe('ts\n');
  });

  // Todo lenguaje que --ready lista tiene que correr de verdad: si no, nightly lanzaría un trabajo que solo falla.
  it('never lists a language that still ends in pending.sh', () => {
    const dir = scriptsTree();
    const ready = runTarget(dir, ['--ready']).stdout.trim().split('\n');

    for (const lang of ready) {
      expect(runTarget(dir, [lang]).status).toBe(0);
    }
  });

  it('is what make test-mutation runs inside the container, with LANG_TARGET', () => {
    const makefile = readFileSync(join(REPO_ROOT, 'Makefile'), 'utf8');

    expect(makefile).toMatch(/^test-mutation:\n\t@bash scripts\/dev\/test-mutation\.sh "\$\(LANG_TARGET\)"$/m);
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
  mkdirSync(join(root, 'scripts/dev'), { recursive: true });
  for (const name of ['test-mutation.sh', 'pending.sh']) {
    if (files[`scripts/dev/${name}`] === undefined) {
      copyFileSync(join(REPO_ROOT, 'scripts/dev', name), join(root, 'scripts/dev', name));
    }
  }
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
    Makefile: 'bench:\n\t@bash scripts/dev/pending.sh $@ "x"\n',
    'package.json': '{}\n',
    'src/backend/drivers/go/go.mod': 'module x\n',
    'src/backend/drivers/jvm/build.gradle.kts': '\n',
    'src/backend/shell/Cargo.toml': '[package]\n',
  };

  it('runs TypeScript and skips the languages that are still pending even if their manifest exists', () => {
    expect(detect(manifests)).toContain('mutation-langs=["ts"]\n');
  });

  it('does not run TypeScript without package.json', () => {
    const rest = Object.fromEntries(Object.entries(manifests).filter(([file]) => file !== 'package.json'));

    expect(detect(rest)).toContain('mutation-langs=[]\n');
  });

  it('adds a language once test-mutation.sh lists it as ready', () => {
    const ready = '#!/usr/bin/env bash\n[ "$1" = --ready ] && printf "ts\\ngo\\n"\n';

    expect(detect({ ...manifests, 'scripts/dev/test-mutation.sh': ready })).toContain('mutation-langs=["ts","go"]\n');
  });

  it('ignores a ready language without a known manifest', () => {
    const ready = '#!/usr/bin/env bash\n[ "$1" = --ready ] && printf "ts\\ncobol\\n"\n';

    expect(detect({ ...manifests, 'scripts/dev/test-mutation.sh': ready })).toContain('mutation-langs=["ts"]\n');
  });
});
