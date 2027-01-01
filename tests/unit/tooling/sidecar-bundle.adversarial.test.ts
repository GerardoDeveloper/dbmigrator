// Pruebas adversariales del empaquetado de los sidecars (001 T021, test-breaker): carpeta de salida con espacios,
// acentos combinantes y emoji, con un enlace simbólico en una carpeta padre y con tramos `..`; un error de sintaxis deja
// intacta la salida anterior y el error dice qué falló; toda entrada que acepta `sidecarEntries` tiene un nombre que la
// salida reconoce como propio (propiedad); y un disco lleno a mitad de la escritura no deja una salida mezclada ni
// truncada. Toda salida va a una carpeta nueva de `mkdtemp`; nada se escribe en el repositorio.
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { Plugin } from 'esbuild';
import * as fc from 'fast-check';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { bundleSidecars } from '../../../scripts/sidecar-bundle/build.ts';
import { sidecarEntries } from '../../../scripts/sidecar-bundle/entries.ts';
import { isOwnedOutputName, OUTPUT_PACKAGE_JSON, replaceOutDir } from '../../../scripts/sidecar-bundle/out-dir.ts';
import { makeTree, removeTrees, REPO_ROOT } from './fixture-tree.ts';

// Interceptor de `writeFileSync` para simular, de forma determinista, un disco lleno: escribe la mitad de los bytes del
// archivo elegido y lanza ENOSPC, como hace el SO. Sin interceptor, pasa al original.
const writeHook: { failOn?: string } = {};

vi.mock('node:fs', async (importOriginal) => {
  const original = await importOriginal<typeof import('node:fs')>();
  const writeFileSync = ((file: fs.PathOrFileDescriptor, data: string | NodeJS.ArrayBufferView, options?: never) => {
    if (writeHook.failOn !== undefined && String(file).endsWith(writeHook.failOn)) {
      const bytes = typeof data === 'string' ? Buffer.from(data) : Buffer.from(data.buffer, data.byteOffset, data.byteLength);
      original.writeFileSync(file, bytes.subarray(0, Math.floor(bytes.length / 2)));
      throw Object.assign(new Error('ENOSPC: no space left on device'), { code: 'ENOSPC' });
    }
    original.writeFileSync(file, data, options);
  }) as typeof original.writeFileSync;
  return { ...original, default: { ...original, writeFileSync }, writeFileSync };
});

// Nombre difícil: espacios, «ñ» precompuesta, «o» con tilde combinante (NFD), emoji y apóstrofo.
const HARD_NAME = "salida ño\u0301 🚀 d'x";
const NOISY_MODULE = /src[\\/]backend[\\/]lib[\\/]uuid[\\/]index\.ts$/;

const temps: string[] = [];
function freshBase(): string {
  const dir = fs.mkdtempSync(join(tmpdir(), 'dbm-bundle-adv-'));
  temps.push(dir);
  return dir;
}

afterEach(() => {
  delete writeHook.failOn;
});

afterAll(() => {
  removeTrees();
  for (const dir of temps.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

// Reemplaza el contenido de un módulo que importan core y engine: con `marker` cambia los bytes de salida.
function rewriteModule(contents: (original: string) => string): Plugin {
  return {
    name: 'test-rewrite-module',
    setup(build) {
      build.onLoad({ filter: NOISY_MODULE }, (args) => ({
        contents: contents(fs.readFileSync(args.path, 'utf8')),
        loader: 'ts',
      }));
    },
  };
}

function snapshot(dir: string): Record<string, string> {
  return Object.fromEntries(
    fs.readdirSync(dir).map((file) => [file, fs.readFileSync(join(dir, file)).toString('base64')]),
  );
}

let referenceDir: string;
let reference: Record<string, string>;

beforeAll(async () => {
  referenceDir = join(freshBase(), 'backend');
  const result = await bundleSidecars({ root: REPO_ROOT, outDir: referenceDir });
  if (!result.ok) throw new Error(`${result.error.code}: ${result.error.detail}`);
  reference = snapshot(referenceDir);
});

describe('sidecar bundle output folder with hard paths', () => {
  // Categoría: Unicode difícil.
  it('writes the same bytes into a folder with spaces, combining marks and emoji', async () => {
    const outDir = join(freshBase(), HARD_NAME, 'backend');

    expect(await bundleSidecars({ root: REPO_ROOT, outDir })).toMatchObject({ ok: true });
    expect(snapshot(outDir)).toEqual(reference);
  });

  // Categoría: seguridad (rutas): una carpeta padre que es un enlace simbólico, como /tmp en macOS.
  it('accepts an output folder under a symlinked parent', async () => {
    const base = freshBase();
    fs.mkdirSync(join(base, 'real'));
    fs.symlinkSync(join(base, 'real'), join(base, 'link'));

    expect(await bundleSidecars({ root: REPO_ROOT, outDir: join(base, 'link', 'backend') })).toMatchObject({
      ok: true,
    });
    expect(snapshot(join(base, 'real', 'backend'))).toEqual(reference);
  });

  // Categoría: valores límite de rutas: tramos `..`, `.` y barra final.
  it('normalizes an output folder with .., . and a trailing slash', async () => {
    const base = freshBase();
    const outDir = `${join(base, 'x')}/../y/./backend/`;

    expect(await bundleSidecars({ root: REPO_ROOT, outDir })).toMatchObject({ ok: true });
    expect(snapshot(join(base, 'y', 'backend'))).toEqual(reference);
  });
});

describe('sidecar bundle with a syntax error', () => {
  // Categoría: recuperación: el empaquetado falla antes de tocar la carpeta.
  it('leaves the previous output untouched', async () => {
    const outDir = join(freshBase(), 'backend');
    fs.cpSync(referenceDir, outDir, { recursive: true });
    const result = await bundleSidecars({
      root: REPO_ROOT,
      outDir,
      plugins: [rewriteModule(() => 'export const = ;')],
    });

    expect(result).toMatchObject({ ok: false, error: { code: 'SIDECAR_BUILD_FAILED' } });
    expect(snapshot(outDir)).toEqual(reference);
  });

  // Categoría: entradas inválidas (trazabilidad del error): el contrato promete «el primer mensaje de esbuild».
  it('reports the first esbuild message, not only the "Build failed" header', async () => {
    const result = await bundleSidecars({
      root: REPO_ROOT,
      outDir: join(freshBase(), 'backend'),
      plugins: [rewriteModule(() => 'export const = ;')],
    });

    expect(result.ok).toBe(false);
    const detail = result.ok ? '' : result.error.detail;
    expect(detail).not.toMatch(/^Build failed with \d+ errors?:?$/);
    expect(detail).toContain('uuid');
    expect(detail).not.toContain(REPO_ROOT);
  });
});

describe('sidecar bundle entry names', () => {
  // Acepta la entrada o la rechaza con un código; lo que no puede pasar es aceptarla con un nombre de salida ajeno.
  function acceptsOnlyOwnedNames(workerName: string): boolean {
    const root = makeTree({ [`src/backend/a/${workerName}.worker.ts`]: '' });
    const entries = sidecarEntries(root);
    return !entries.ok || entries.value.every((entry) => isOwnedOutputName(`${entry.out}.js`));
  }

  // Categoría: entradas inválidas: nombres de hilo con punto, mayúscula, vacío, no ASCII o guion inicial.
  it.each([['chunk.pool'], ['Pump'], [''], ['ñandú'], ['-x'], ['a b']])(
    'does not accept the worker %j with an output name the output folder would not own',
    (name) => {
      expect(acceptsOnlyOwnedNames(name)).toBe(true);
    },
  );

  // Categoría: propiedad: una entrada aceptada que la salida no reconoce como propia nunca se podría escribir.
  it('accepts only workers whose output name the output folder recognizes as owned (property)', () => {
    const segment = fc.stringMatching(/^[A-Za-z0-9._ñ -]{0,12}$/);
    const outcome = fc.check(fc.property(segment, acceptsOnlyOwnedNames), { numRuns: 60, seed: 21 });

    expect(outcome.counterexample).toBeNull();
  });
});

describe('sidecar bundle output replaced on a full disk', () => {
  // Categoría: errores de dependencias (disco lleno) y recuperación tras caída.
  it('keeps the previous consistent output when the disk fills up while writing engine.js', () => {
    const outDir = join(freshBase(), 'backend');
    fs.cpSync(referenceDir, outDir, { recursive: true });
    const previous = fs.readdirSync(outDir);
    const files = [
      { name: 'core.js', contents: '// core nuevo\n' },
      { name: 'engine.js', contents: '// engine nuevo, bastante más largo que la mitad\n' },
      { name: 'package.json', contents: OUTPUT_PACKAGE_JSON },
    ];
    writeHook.failOn = 'engine.js';

    expect(replaceOutDir(outDir, files, previous)).toEqual({
      ok: false,
      error: { code: 'SIDECAR_WRITE_FAILED', detail: 'ENOSPC' },
    });
    // Una salida mezclada (core nuevo con engine viejo) o un archivo truncado no es ninguna de las dos versiones.
    expect(snapshot(outDir)).toEqual(reference);
  });

  // Categoría: errores de dependencias: el disco se llena en el primer archivo.
  it('never leaves a truncated core.js behind', () => {
    const outDir = join(freshBase(), 'backend');
    fs.cpSync(referenceDir, outDir, { recursive: true });
    writeHook.failOn = 'core.js';

    const result = replaceOutDir(outDir, [{ name: 'core.js', contents: '// core nuevo y completo\n' }], []);

    expect(result).toMatchObject({ ok: false, error: { code: 'SIDECAR_WRITE_FAILED' } });
    expect(fs.readFileSync(join(outDir, 'core.js')).toString('base64')).toBe(reference['core.js']);
  });
});
