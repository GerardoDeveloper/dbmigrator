// Recuperación del reemplazo de la salida de los sidecars (001 T021): una corrida cortada entre los pasos del reemplazo
// deja carpetas hermanas (`.backend.dbm-new`, `.backend.dbm-old`) que la próxima corrida termina o deshace sola, sin
// rechazar su propia salida y sin borrar nada ajeno; y un hilo con un nombre que la salida no reconoce se rechaza con
// su propio código. Todo bajo un mkdtemp propio.
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';

import { sidecarEntries } from '../../../scripts/sidecar-bundle/entries.ts';
import {
  claimOutDir,
  OUTPUT_PACKAGE_JSON,
  recoverOutDir,
  replaceOutDir,
} from '../../../scripts/sidecar-bundle/out-dir.ts';
import { makeTree, removeTrees } from './fixture-tree.ts';

const sandboxes: string[] = [];
function sandbox(): string {
  const dir = mkdtempSync(join(tmpdir(), 'dbm-bundle-rec-'));
  sandboxes.push(dir);
  return dir;
}

afterAll(() => {
  removeTrees();
  for (const dir of sandboxes.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function folder(path: string, files: Readonly<Record<string, string>>): void {
  mkdirSync(path, { recursive: true });
  for (const [name, content] of Object.entries(files)) writeFileSync(join(path, name), content);
}

const OLD = { 'core.js': 'old core', 'package.json': OUTPUT_PACKAGE_JSON };
const NEW = { 'core.js': 'new core', 'package.json': OUTPUT_PACKAGE_JSON };

describe('sidecar bundle output recovery', () => {
  it('puts the previous output back when a run stopped between the two renames', () => {
    const base = sandbox();
    folder(join(base, '.backend.dbm-old'), OLD);
    folder(join(base, '.backend.dbm-new'), NEW);

    expect(recoverOutDir(join(base, 'backend'))).toEqual({ ok: true, value: undefined });
    expect(readFileSync(join(base, 'backend', 'core.js'), 'utf8')).toBe('old core');
    expect(readdirSync(base)).toEqual(['backend']);
  });

  it('finishes a swap that stopped before emptying the displaced output', () => {
    const base = sandbox();
    folder(join(base, 'backend'), NEW);
    folder(join(base, '.backend.dbm-old'), OLD);

    expect(recoverOutDir(join(base, 'backend')).ok).toBe(true);
    expect(readFileSync(join(base, 'backend', 'core.js'), 'utf8')).toBe('new core');
    expect(readdirSync(base)).toEqual(['backend']);
  });

  it('drops a staging folder with a truncated package.json and does not reject it', () => {
    const base = sandbox();
    folder(join(base, 'backend'), OLD);
    folder(join(base, '.backend.dbm-new'), { 'package.json': '{"ty' });

    expect(recoverOutDir(join(base, 'backend')).ok).toBe(true);
    expect(readdirSync(base)).toEqual(['backend']);
    expect(claimOutDir(join(base, 'backend'))).toEqual({ ok: true, value: ['core.js', 'package.json'] });
  });

  it('refuses a sibling folder with a foreign file and deletes nothing', () => {
    const base = sandbox();
    folder(join(base, '.backend.dbm-old'), { ...OLD, 'notes.txt': 'ajeno' });

    expect(recoverOutDir(join(base, 'backend'))).toMatchObject({
      ok: false,
      error: { code: 'SIDECAR_OUT_DIR_NOT_OWNED', detail: 'notes.txt' },
    });
    expect(readdirSync(join(base, '.backend.dbm-old')).sort()).toEqual(['core.js', 'notes.txt', 'package.json']);
    expect(existsSync(join(base, 'backend'))).toBe(false);
  });

  it('leaves nothing beside the output after a full replacement', () => {
    const base = sandbox();
    folder(join(base, 'backend'), { ...OLD, 'gone.worker.js': 'old worker' });
    const previous = claimOutDir(join(base, 'backend'));
    if (!previous.ok) throw new Error(previous.error.code);

    const files = Object.entries(NEW).map(([name, contents]) => ({ name, contents }));
    expect(replaceOutDir(join(base, 'backend'), files, previous.value)).toEqual({
      ok: true,
      value: ['core.js', 'package.json'],
    });
    expect(readdirSync(base)).toEqual(['backend']);
    expect(readdirSync(join(base, 'backend')).sort()).toEqual(['core.js', 'package.json']);
  });
});

describe('sidecar bundle entry name rule', () => {
  it('rejects a worker whose output name the output folder would not own, with its source path', () => {
    const root = makeTree({ 'src/backend/a/Pump.worker.ts': '' });

    expect(sidecarEntries(root)).toEqual({
      ok: false,
      error: { code: 'SIDECAR_BAD_ENTRY_NAME', detail: 'src/backend/a/Pump.worker.ts' },
    });
  });
});
