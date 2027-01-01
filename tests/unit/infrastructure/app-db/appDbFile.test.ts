// Archivo de la App DB en el SO (001 T042, §14, §10.7): se crea solo para el dueño, no se sigue un enlace, una base o
// una carpeta sin permiso de escritura se informa como `read_only` y los permisos sueltos se ajustan.
import { chmodSync, existsSync, mkdirSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import {
  APP_DB_FILE_MODE,
  createOwnerOnlyFile,
  prepareAppDbFile,
  restrictToOwner,
  syncToDisk,
} from '@infrastructure/app-db/appDbFile';

import { removeTempDirs, tempDir } from './temp-dirs.ts';

const IS_WINDOWS = process.platform === 'win32';
const OWNER_ONLY = IS_WINDOWS ? 0o666 : APP_DB_FILE_MODE;
const dirsToUnlock: string[] = [];

afterEach(() => {
  for (const dir of dirsToUnlock.splice(0)) chmodSync(dir, 0o700);
  removeTempDirs();
});

describe('prepareAppDbFile', () => {
  it('creates a missing file empty and for the owner only', () => {
    const path = join(tempDir(), 'dbmigrator.db');

    expect(prepareAppDbFile(path)).toEqual({ ok: true, value: undefined });
    expect(statSync(path).size).toBe(0);
    expect(statSync(path).mode & 0o777).toBe(OWNER_ONLY);
  });

  it('keeps an existing file as it is', () => {
    const path = join(tempDir(), 'dbmigrator.db');
    writeFileSync(path, 'content', { mode: 0o644 });

    expect(prepareAppDbFile(path).ok).toBe(true);
    expect(statSync(path).mode & 0o777).toBe(IS_WINDOWS ? 0o666 : 0o644);
  });

  it('rejects a symbolic link and a folder', () => {
    const dir = tempDir();
    writeFileSync(join(dir, 'real.db'), '');
    symlinkSync(join(dir, 'real.db'), join(dir, 'link.db'));
    mkdirSync(join(dir, 'folder.db'));

    expect(prepareAppDbFile(join(dir, 'link.db'))).toEqual({ ok: false, error: { code: 'unsafe_path' } });
    expect(prepareAppDbFile(join(dir, 'folder.db'))).toEqual({ ok: false, error: { code: 'unsafe_path' } });
  });

  it('reports a file or a folder that cannot be written as read_only', () => {
    const dir = tempDir();
    const file = join(dir, 'locked.db');
    writeFileSync(file, '', { mode: 0o400 });
    const lockedDir = join(dir, 'locked');
    mkdirSync(lockedDir);
    writeFileSync(join(lockedDir, 'dbmigrator.db'), '');
    chmodSync(lockedDir, 0o500);
    dirsToUnlock.push(lockedDir);

    expect(prepareAppDbFile(file)).toEqual({ ok: false, error: { code: 'read_only' } });
    expect(prepareAppDbFile(join(lockedDir, 'dbmigrator.db'))).toEqual({ ok: false, error: { code: 'read_only' } });
    expect(prepareAppDbFile(join(lockedDir, 'new.db'))).toEqual({
      ok: false,
      error: { code: 'open_failed', storageCode: 'EACCES' },
    });
  });

  it('reports a missing parent folder as open_failed with its code', () => {
    expect(prepareAppDbFile(join(tempDir(), 'missing', 'dbmigrator.db'))).toEqual({
      ok: false,
      error: { code: 'open_failed', storageCode: 'ENOENT' },
    });
  });
});

describe('createOwnerOnlyFile', () => {
  it('refuses to overwrite an existing file or to follow a link', () => {
    const dir = tempDir();
    writeFileSync(join(dir, 'exists'), 'x');
    symlinkSync(join(dir, 'nowhere'), join(dir, 'dangling'));

    expect(() => {
      createOwnerOnlyFile(join(dir, 'exists'));
    }).toThrow(expect.objectContaining({ code: 'EEXIST' }));
    expect(() => {
      createOwnerOnlyFile(join(dir, 'dangling'));
    }).toThrow();
    expect(existsSync(join(dir, 'nowhere'))).toBe(false);
  });
});

describe('restrictToOwner', () => {
  it('removes group and other permissions from the database and its WAL files, and skips missing ones', () => {
    const path = join(tempDir(), 'dbmigrator.db');
    writeFileSync(path, '', { mode: 0o664 });
    writeFileSync(`${path}-wal`, '', { mode: 0o644 });
    restrictToOwner(path);

    expect(statSync(path).mode & 0o777).toBe(OWNER_ONLY);
    expect(statSync(`${path}-wal`).mode & 0o777).toBe(OWNER_ONLY);
    expect(existsSync(`${path}-shm`)).toBe(false);
  });
});

describe('syncToDisk', () => {
  it('flushes a file and a folder, and fails on a missing path', () => {
    const dir = tempDir();
    writeFileSync(join(dir, 'f'), 'x');

    expect(() => {
      syncToDisk(join(dir, 'f'));
      syncToDisk(dir, true);
    }).not.toThrow();
    expect(() => {
      syncToDisk(join(dir, 'missing'));
    }).toThrow(expect.objectContaining({ code: 'ENOENT' }));
  });
});
