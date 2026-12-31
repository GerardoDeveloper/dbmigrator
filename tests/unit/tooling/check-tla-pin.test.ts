// Control del pin de tla-ts (015 T034 (a), FR-043): scripts/dev/check-tla-pin.py compara tools.lock con package.json y
// package-lock.json. Árboles temporales con cada falla sembrada, más el control positivo sobre los archivos reales.
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { runBounded } from '../../support/bounded-spawn.ts';
import { makeTree, removeTrees, REPO_ROOT } from './fixture-tree.ts';

const CHECK = join(REPO_ROOT, 'scripts/dev/check-tla-pin.py');
const VERSION = '0.0.22';
const INTEGRITY = 'sha512-vQI5Rq1NevTZawb0SjLhdz3yWZxNWJpfVMTsxQWOlOrHgZXw0xZ8ojoxOPc7qtJDZUVbjtunZCVp+VNibn01eA==';
const LOCK = `NODE_VERSION=24.21.0\nTLA_TS_VERSION=${VERSION}\nTLA_TS_INTEGRITY=${INTEGRITY}\n`;

interface Tree {
  readonly lock?: string;
  readonly manifest?: unknown;
  readonly packageLock?: unknown;
}

const manifest = (spec: string): unknown => ({ devDependencies: { 'tla-ts': spec } });
const packageLock = (spec: string, version: string, integrity: string): unknown => ({
  packages: { '': { devDependencies: { 'tla-ts': spec } }, 'node_modules/tla-ts': { version, integrity } },
});

function runCheck(tree: Tree): { status: number | null; out: string } {
  const root = makeTree({
    'tools.lock': tree.lock ?? LOCK,
    'package.json': JSON.stringify(tree.manifest ?? manifest(VERSION)),
    'package-lock.json': JSON.stringify(tree.packageLock ?? packageLock(VERSION, VERSION, INTEGRITY)),
  });
  const files = ['tools.lock', 'package.json', 'package-lock.json'].map((name) => join(root, name));
  const result = runBounded('python3', [CHECK, ...files], { env: { PATH: process.env['PATH'] ?? '/usr/bin:/bin' } });
  return { status: result.status, out: `${result.stdout}${result.stderr}` };
}

afterEach(removeTrees);

describe('check-tla-pin.py keeps tla-ts pinned in the three files', () => {
  it('passes on the real repository files', () => {
    const files = ['docker/dev/tools.lock', 'package.json', 'package-lock.json'].map((name) => join(REPO_ROOT, name));
    const result = runBounded('python3', [CHECK, ...files]);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain(`tla-ts ${VERSION} coincide`);
  });

  it('passes when the three files agree', () => {
    expect(runCheck({}).status).toBe(0);
  });

  it.each([
    ['a caret range in package.json', { manifest: manifest(`^${VERSION}`) }, 'devDependencies.tla-ts'],
    ['another version in package.json', { manifest: manifest('0.0.23') }, 'devDependencies.tla-ts'],
    [
      'tla-ts as a runtime dependency',
      { manifest: { dependencies: { 'tla-ts': VERSION }, devDependencies: { 'tla-ts': VERSION } } },
      'va solo en devDependencies',
    ],
    ['another root spec in the lock', { packageLock: packageLock('~0.0.22', VERSION, INTEGRITY) }, 'la raíz pide'],
    ['another installed version', { packageLock: packageLock(VERSION, '0.0.23', INTEGRITY) }, 'instala tla-ts'],
    ['another integrity in the lock', { packageLock: packageLock(VERSION, VERSION, 'sha512-otra==') }, 'la integridad'],
    ['no tla-ts in the lock', { packageLock: { packages: {} } }, 'instala tla-ts'],
    ['no integrity pin', { lock: `TLA_TS_VERSION=${VERSION}\n` }, 'falta TLA_TS_VERSION o TLA_TS_INTEGRITY'],
    ['a repeated pin', { lock: `${LOCK}TLA_TS_VERSION=0.0.23\n` }, 'ya está asignado'],
  ])('fails with %s', (_name, tree: Tree, message) => {
    const run = runCheck(tree);

    expect(run.status).toBe(1);
    expect(run.out).toContain(message);
  });

  it('accepts quoted pins, as the shell reads them', () => {
    const lock = `TLA_TS_VERSION='${VERSION}'\nTLA_TS_INTEGRITY="${INTEGRITY}"\n`;

    expect(runCheck({ lock }).status).toBe(0);
  });
});
