// Pruebas adversariales de scripts/dev/npm-run.sh, ronda 2 (001 T008, 015 FR-015): lo que su contrato promete y
// scripts/dev/test-npm-run.sh no comprueba. Se midió con mutantes a mano del script: sobreviven el rebuild que falla
// (`|| fail` → `|| true`), la comparación exacta del nombre en la lista blanca (`grep -qxF` → `grep -qF`) y la
// profundidad con la que se revisa la caché. Cada caso arma un proyecto npm mínimo sin red (npm offline y dependencias
// locales empaquetadas con `npm pack`).
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { makeTree, removeTrees, REPO_ROOT } from './fixture-tree.ts';

const RUNNER = join(REPO_ROOT, 'scripts/dev/npm-run.sh');
// npm, rebuild e install con lock tardan; el tope evita colgar la suite si npm intenta salir a la red.
const NPM_TIMEOUT_MS = 120_000;
// bash por ruta absoluta: la imagen dev lo trae en /bin (no depende del PATH).
const BASH = '/bin/bash';

interface Run {
  readonly status: number | null;
  readonly output: string;
}

let base = '';

// Corre un comando en `cwd` con npm offline, la caché del árbol y las variables extra.
function sh(cwd: string, command: string, env: Readonly<Record<string, string>> = {}): Run {
  const result = spawnSync(BASH, ['-c', command], {
    cwd,
    encoding: 'utf8',
    timeout: NPM_TIMEOUT_MS,
    env: {
      ...process.env,
      npm_config_offline: 'true',
      npm_config_cache: join(base, 'cache'),
      npm_config_loglevel: 'error',
      ...env,
    },
  });
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
}

// Paquete local con un script `install` dado, empaquetado en <base>/<nombre>-1.0.0.tgz.
function pack(name: string, install: string): void {
  const dir = join(base, `src-${name}`);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name, version: '1.0.0', scripts: { install } }));
  expect(sh(base, `npm pack --silent ./src-${name}`).status).toBe(0);
}

// Proyecto con esas dependencias locales, su lock y un script `verify` dado.
function project(dir: string, deps: readonly string[], verify: string): string {
  const path = join(base, dir);
  mkdirSync(path, { recursive: true });
  const dependencies = Object.fromEntries(deps.map((dep) => [dep, `file:../${dep}-1.0.0.tgz`]));
  const manifest = { name: 'p', version: '1.0.0', private: true, dependencies, scripts: { verify } };
  writeFileSync(join(path, 'package.json'), JSON.stringify(manifest));
  expect(sh(path, 'npm install --package-lock-only --ignore-scripts --silent').status).toBe(0);
  return path;
}

function allow(name: string, content: string): string {
  const file = join(base, name);
  writeFileSync(file, content);
  return file;
}

interface RunnerCall {
  readonly args: string;
  readonly allowFile: string;
  readonly env?: Readonly<Record<string, string>>;
}

const runner = (cwd: string, call: RunnerCall): Run =>
  sh(cwd, `${BASH} ${RUNNER} ${call.args}`, { DBM_NPM_ALLOW_SCRIPTS: call.allowFile, ...call.env });

beforeAll(() => {
  base = makeTree({});
  pack('dep-bad', 'exit 7');
  pack('dep', 'exit 0');
  pack('dep-mark', 'touch "$DBM_MARK"');
});

afterAll(removeTrees);

describe('npm-run.sh keeps the promises of its contract', () => {
  it('fails with its message and does not run the script when an allowed rebuild fails', () => {
    const dir = project('rebuild-fails', ['dep-bad'], 'touch verify-ran');

    const run = runner(dir, { args: 'verify', allowFile: allow('allow-bad', 'dep-bad\n') });

    expect(run.status).toBe(1);
    expect(run.output).toContain('npm-run: falló npm rebuild dep-bad');
    expect(sh(dir, 'test ! -e verify-ran').status).toBe(0);
  });

  it('returns the exit code of the script it runs', () => {
    const dir = project('script-code', [], 'exit 3');

    expect(runner(dir, { args: 'verify', allowFile: allow('allow-none', '') }).status).toBe(3);
  });

  it('warns about a package with scripts whose name is only a prefix of an allowed one', () => {
    const dir = project('prefix', ['dep'], 'exit 0');

    const run = runner(dir, { args: '', allowFile: allow('allow-longer', 'dep-mark\n') });

    expect(run.status).toBe(0);
    expect(run.output).toContain('AVISO: dep trae scripts de instalación');
  });

  it('runs the allowed scripts even with Windows line endings in the allow list', () => {
    const dir = project('crlf', ['dep-mark'], 'exit 0');

    const run = runner(dir, {
      args: '',
      allowFile: allow('allow-crlf', 'dep-mark\r\n'),
      env: { DBM_MARK: join(base, 'crlf-mark') },
    });

    expect(run.status).toBe(0);
    expect(sh(base, 'test -e crlf-mark').status).toBe(0);
  });

  it('switches to a temporary cache when a cache folder three levels down belongs to another uid', () => {
    const dir = project('deep-cache', [], 'exit 0');
    const cache = join(base, 'deep');
    const blocked = join(cache, '_cacache/index-v5/aa');
    mkdirSync(blocked, { recursive: true });
    chmodSync(blocked, 0o555);

    const run = runner(dir, { args: '', allowFile: allow('allow-none-2', ''), env: { npm_config_cache: cache } });
    chmodSync(blocked, 0o755);

    expect(run.output).toContain('AVISO: la caché de npm');
    expect(run.status).toBe(0);
  });

  it('explains with its own message a lock that npm accepts but has a UTF-8 BOM', () => {
    const dir = project('bom', ['dep'], 'exit 0');
    const lock = join(dir, 'package-lock.json');
    writeFileSync(lock, `\uFEFF${readFileSync(lock, 'utf8')}`);

    const run = runner(dir, { args: '', allowFile: allow('allow-none-3', '') });

    expect(run.output).not.toContain('Traceback');
    expect(run.status === 0 || run.output.includes('npm-run:')).toBe(true);
  });
});
