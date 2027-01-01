// Carpeta de salida del empaquetado de los sidecars (001 T021): se empaqueta en memoria y se escribe solo con éxito; una
// carpeta que no es salida nuestra (archivo ajeno, subcarpeta, enlace simbólico, package.json distinto) se rechaza con
// SIDECAR_OUT_DIR_NOT_OWNED sin tocar nada; al reemplazar no queda ningún hilo viejo. Todo bajo un mkdtemp propio.
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';

import { bundleSidecars } from '../../../scripts/sidecar-bundle/build.ts';
import { isOwnedOutputName } from '../../../scripts/sidecar-bundle/out-dir.ts';
import { makeTree, removeTrees, REPO_ROOT, runNode } from './fixture-tree.ts';

const sandboxes: string[] = [];
function sandbox(): string {
  const dir = mkdtempSync(join(tmpdir(), 'dbm-bundle-out-'));
  sandboxes.push(dir);
  return dir;
}

afterAll(() => {
  removeTrees();
  for (const dir of sandboxes.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const OWN_PACKAGE_JSON = `${JSON.stringify({ type: 'module' })}\n`;
const FOREIGN = 'no es del empaquetado';

// Una carpeta con una salida previa nuestra (con un hilo que ya no existe) y, si se pide, archivos extra.
function previousOutput(extra: Readonly<Record<string, string>> = {}): string {
  const dir = join(sandbox(), 'backend');
  mkdirSync(dir);
  const files = { 'core.js': 'old core', 'package.json': OWN_PACKAGE_JSON, 'gone.worker.js': 'old worker', ...extra };
  for (const [name, content] of Object.entries(files)) writeFileSync(join(dir, name), content);
  return dir;
}

function snapshot(dir: string): Record<string, string> {
  const files: Record<string, string> = {};
  for (const name of readdirSync(dir).sort()) {
    const path = join(dir, name);
    files[name] = lstatSync(path).isFile() ? readFileSync(path, 'utf8') : 'not-a-file';
  }
  return files;
}

// Raíz mínima con la que esbuild falla enseguida: no existe ninguna entrada.
function brokenRoot(): string {
  return makeTree({ 'package.json': JSON.stringify({ engines: { node: '24.21.0' } }), 'tsconfig.node.json': '{}' });
}

describe('sidecar bundle output ownership rule', () => {
  it.each(['core.js', 'engine.js', 'package.json', 'parent-watchdog.worker.js', 'chunk-2.worker.js'])(
    'recognizes %s as an output of the script',
    (name) => {
      expect(isOwnedOutputName(name)).toBe(true);
    },
  );

  it.each(['index.js', 'core.mjs', 'Core.js', '.worker.js', 'a.worker.js.map', 'x/y.worker.js', '..', 'README.md'])(
    'does not recognize %s',
    (name) => {
      expect(isOwnedOutputName(name)).toBe(false);
    },
  );
});

describe('sidecar bundle output folder', () => {
  it('replaces a previous output and leaves no stale worker', async () => {
    const outDir = previousOutput();

    const result = await bundleSidecars({ root: REPO_ROOT, outDir });

    expect(result.ok).toBe(true);
    expect(readdirSync(outDir).sort()).toEqual(['core.js', 'engine.js', 'package.json', 'parent-watchdog.worker.js']);
    expect(readFileSync(join(outDir, 'core.js'), 'utf8')).not.toBe('old core');
  });

  it('writes into an existing empty folder', async () => {
    const outDir = sandbox();

    expect((await bundleSidecars({ root: REPO_ROOT, outDir })).ok).toBe(true);
    expect(readdirSync(outDir)).toContain('engine.js');
  });

  it('keeps the previous output intact when esbuild fails', async () => {
    const outDir = previousOutput();
    const before = snapshot(outDir);

    const result = await bundleSidecars({ root: brokenRoot(), outDir });

    expect(result).toMatchObject({ ok: false, error: { code: 'SIDECAR_BUILD_FAILED' } });
    expect(snapshot(outDir)).toEqual(before);
  });

  it('does not create the folder when esbuild fails', async () => {
    const outDir = join(sandbox(), 'missing');

    await bundleSidecars({ root: brokenRoot(), outDir });

    expect(existsSync(outDir)).toBe(false);
  });

  it.each([
    ['a foreign file', { 'notes.txt': FOREIGN }],
    ['a package.json that is not ours', { 'package.json': FOREIGN }],
  ])('refuses a folder with %s and touches nothing', async (_label, extra) => {
    const outDir = previousOutput(extra);
    const before = snapshot(outDir);

    const result = await bundleSidecars({ root: REPO_ROOT, outDir });

    expect(result).toMatchObject({ ok: false, error: { code: 'SIDECAR_OUT_DIR_NOT_OWNED' } });
    expect(snapshot(outDir)).toEqual(before);
  });

  it('refuses a folder with a subfolder, even one with an output name, and does not enter it', async () => {
    const outDir = previousOutput();
    mkdirSync(join(outDir, 'engine.js'));
    writeFileSync(join(outDir, 'engine.js', 'inside.txt'), FOREIGN);

    const result = await bundleSidecars({ root: REPO_ROOT, outDir });

    expect(result).toMatchObject({ ok: false, error: { code: 'SIDECAR_OUT_DIR_NOT_OWNED' } });
    expect(readFileSync(join(outDir, 'engine.js', 'inside.txt'), 'utf8')).toBe(FOREIGN);
  });

  it('refuses a folder where an output name is a symbolic link, and leaves its target intact', async () => {
    const elsewhere = join(sandbox(), 'foreign.txt');
    writeFileSync(elsewhere, FOREIGN);
    const outDir = join(sandbox(), 'backend');
    mkdirSync(outDir);
    symlinkSync(elsewhere, join(outDir, 'engine.js'));

    const result = await bundleSidecars({ root: REPO_ROOT, outDir });

    expect(result).toMatchObject({ ok: false, error: { code: 'SIDECAR_OUT_DIR_NOT_OWNED' } });
    expect(readFileSync(elsewhere, 'utf8')).toBe(FOREIGN);
    expect(lstatSync(join(outDir, 'engine.js')).isSymbolicLink()).toBe(true);
  });

  it('refuses an output folder that is a symbolic link and writes nothing behind it', async () => {
    const target = sandbox();
    const outDir = join(sandbox(), 'link');
    symlinkSync(target, outDir);

    const result = await bundleSidecars({ root: REPO_ROOT, outDir });

    expect(result).toMatchObject({ ok: false, error: { code: 'SIDECAR_OUT_DIR_NOT_OWNED' } });
    expect(readdirSync(target)).toEqual([]);
  });

  it('refuses an output path that is a file', async () => {
    const outDir = join(sandbox(), 'file');
    writeFileSync(outDir, FOREIGN);

    const result = await bundleSidecars({ root: REPO_ROOT, outDir });

    expect(result).toMatchObject({ ok: false, error: { code: 'SIDECAR_OUT_DIR_NOT_OWNED' } });
    expect(readFileSync(outDir, 'utf8')).toBe(FOREIGN);
  });
});

describe('build-sidecars CLI output folder', () => {
  it('exits with 1 and the fixed code when the folder is not ours, and touches nothing', () => {
    const outDir = previousOutput({ 'notes.txt': FOREIGN });
    const before = snapshot(outDir);

    const run = runNode('scripts/build-sidecars.ts', [`--out-dir=${outDir}`]);

    expect(run.status).toBe(1);
    expect(run.stderr).toContain('build-sidecars: SIDECAR_OUT_DIR_NOT_OWNED:');
    expect(snapshot(outDir)).toEqual(before);
  });
});
