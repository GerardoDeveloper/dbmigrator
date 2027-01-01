// Empaquetado de los sidecars con esbuild (001 T021, NC-001.3): entradas de core, engine y cada hilo con el nombre que el
// código busca, hilos nuevos que no salen en el paquete, destino el Node de engines, salida reproducible y sin rutas del
// equipo, better-sqlite3 externo y cargado recién al usarse, pino sin los hilos de sus transportes, y el CLI.
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { bundleSidecars, nodeTarget, type BundleReport } from '../../../scripts/sidecar-bundle/build.ts';
import { findWorkerEntries, sidecarEntries } from '../../../scripts/sidecar-bundle/entries.ts';
import { makeTree, removeTrees, REPO_ROOT, runNode } from './fixture-tree.ts';
import { unbundledWorkers } from './worker-references.ts';

const outDirs: string[] = [];
function freshOutDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'dbm-bundle-'));
  outDirs.push(dir);
  return join(dir, 'backend');
}

afterAll(() => {
  removeTrees();
  for (const dir of outDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const PACKAGE_JSON = JSON.stringify({ engines: { node: '24.21.0' } });

describe('sidecar bundle entries', () => {
  it('has core, engine and the parent watchdog worker with the names the code looks for', () => {
    const entries = sidecarEntries(REPO_ROOT);

    expect(entries.ok && entries.value).toEqual(
      expect.arrayContaining([
        { in: 'src/backend/main/index.ts', out: 'core' },
        { in: 'src/backend/engine-host/main.ts', out: 'engine' },
        { in: 'src/backend/infrastructure/system/parent-watchdog.worker.ts', out: 'parent-watchdog.worker' },
      ]),
    );
  });

  it('bundles every worker that the code of src/backend launches', () => {
    expect(unbundledWorkers(REPO_ROOT)).toEqual([]);
  });

  it('finds a new worker in any folder without touching the script', () => {
    const root = makeTree({
      'src/backend/engine-host/worker-pool/chunk.worker.ts': '',
      'src/backend/engine-host/worker-pool/chunk.ts': '',
    });

    expect(findWorkerEntries(root)).toEqual([
      { in: 'src/backend/engine-host/worker-pool/chunk.worker.ts', out: 'chunk.worker' },
    ]);
  });

  it('flags a worker the code launches under a name that is not a bundle entry', () => {
    const root = makeTree({
      'src/backend/a/launcher.ts':
        "import { Worker } from 'node:worker_threads';\nnew Worker(new URL(`./pump.worker${'.js'}`, import.meta.url));\n",
    });

    expect(unbundledWorkers(root)).toEqual(['src/backend/a/launcher.ts: pump.worker no es una entrada del paquete']);
  });

  it('flags a worker started from a file without the .worker suffix', () => {
    const root = makeTree({
      'src/backend/a/launcher.ts':
        "import { Worker } from 'node:worker_threads';\nnew Worker(new URL('./helper.js', import.meta.url));\n",
      'src/backend/a/helper.ts': '',
    });

    expect(unbundledWorkers(root)).toEqual(['src/backend/a/launcher.ts: new Worker sin ./<nombre>.worker']);
  });

  it('rejects two entries with the same output name, because the output folder is flat', () => {
    const root = makeTree({ 'src/backend/a/x.worker.ts': '', 'src/backend/b/x.worker.ts': '' });

    expect(sidecarEntries(root)).toEqual({ ok: false, error: { code: 'SIDECAR_DUPLICATE_ENTRY', detail: 'x.worker' } });
  });
});

describe('sidecar bundle target', () => {
  it('targets the Node version of engines', () => {
    expect(nodeTarget(REPO_ROOT)).toEqual({ ok: true, value: '24.21.0' });
  });

  it.each([['{}'], [JSON.stringify({ engines: { node: '>=24' } })], [JSON.stringify({ engines: { node: 24 } })]])(
    'rejects engines that is not an exact version: %s',
    (pkg) => {
      const root = makeTree({ 'package.json': pkg });

      expect(nodeTarget(root)).toMatchObject({ ok: false, error: { code: 'SIDECAR_BAD_ENGINES' } });
    },
  );
});

describe('sidecar bundle output', () => {
  let first: BundleReport;
  let firstDir: string;

  beforeAll(async () => {
    firstDir = freshOutDir();
    const result = await bundleSidecars({ root: REPO_ROOT, outDir: firstDir });
    if (!result.ok) throw new Error(`${result.error.code}: ${result.error.detail}`);
    first = result.value;
  });

  const read = (file: string): string => readFileSync(join(firstDir, file), 'utf8');

  it('writes core.js, engine.js, each worker and a package.json that marks them as ESM, side by side', () => {
    expect(readdirSync(firstDir).sort()).toEqual(['core.js', 'engine.js', 'package.json', 'parent-watchdog.worker.js']);
    expect([...first.outputs].sort()).toEqual(readdirSync(firstDir).sort());
    expect(JSON.parse(read('package.json'))).toEqual({ type: 'module' });
  });

  it('is byte-for-byte reproducible and does not depend on the output folder', async () => {
    const secondDir = freshOutDir();
    await bundleSidecars({ root: REPO_ROOT, outDir: secondDir });

    for (const file of first.outputs) {
      expect({ file, same: readFileSync(join(secondDir, file)).equals(readFileSync(join(firstDir, file))) }).toEqual({
        file,
        same: true,
      });
    }
  });

  it('publishes no path of the machine that built it and no source map', () => {
    for (const file of first.outputs) {
      expect(read(file)).not.toContain(REPO_ROOT);
      expect(read(file)).not.toContain(firstDir);
      expect(read(file)).not.toContain('sourceMappingURL');
    }
  });

  it('keeps better-sqlite3 outside and loads it only when used, never as a hoisted import', () => {
    expect([...first.inputs].some((input) => input.includes('node_modules/better-sqlite3/'))).toBe(false);
    expect(read('core.js')).toContain('__require("better-sqlite3")');
    expect(read('core.js')).not.toMatch(/^import .* from ["']better-sqlite3["']/m);
  });

  it('bundles pino without the thread code of its transports', () => {
    expect([...first.inputs].some((input) => input.includes('node_modules/pino/'))).toBe(true);
    expect([...first.inputs].some((input) => input.includes('node_modules/thread-stream/'))).toBe(false);
  });

  it('imports only Node built-ins at the top of each file, before the entry takes stdout', () => {
    for (const file of first.outputs.filter((output) => output.endsWith('.js'))) {
      const imports = read(file).match(/^import .* from ["'][^"']+["'];?$/gm) ?? [];
      for (const line of imports) expect(`${file}: ${line}`).toMatch(/from ["']node:[^"']+["']/);
    }
  });

  it('fails with SIDECAR_BUILD_FAILED when esbuild cannot resolve an entry', async () => {
    const root = makeTree({ 'package.json': PACKAGE_JSON, 'tsconfig.node.json': '{}' });

    expect(await bundleSidecars({ root, outDir: freshOutDir() })).toMatchObject({
      ok: false,
      error: { code: 'SIDECAR_BUILD_FAILED' },
    });
  });
});

describe('build-sidecars CLI', () => {
  it('bundles into --out-dir and lists the files', () => {
    const outDir = freshOutDir();
    const run = runNode('scripts/build-sidecars.ts', [`--out-dir=${outDir}`]);

    expect(run.status).toBe(0);
    expect(run.stdout).toContain(join(outDir, 'engine.js'));
    expect(readdirSync(outDir)).toContain('parent-watchdog.worker.js');
  });

  it.each([['--out-dir=relative/dir'], ['--unknown']])('exits with 2 on bad arguments: %s', (arg) => {
    const run = runNode('scripts/build-sidecars.ts', [arg]);

    expect(run.status).toBe(2);
    expect(run.stderr).toContain('build-sidecars: uso:');
  });
});
