// Bloqueo de la carpeta de datos (001 T043 y T041, historia 6 escenario 1): defensa de core si falla la instancia única
// del shell. Un segundo dueño falla enseguida con `held`, el bloqueo se suelta al cerrar, la carpeta se crea solo del
// dueño, y los temporales huérfanos de la copia se borran solo con el bloqueo tomado y solo si tienen su nombre exacto.
import { randomUUID } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readdirSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import Sqlite from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';

import { sweepOrphanSnapshots } from '@infrastructure/app-db/appDbBackup';
import { INSTANCE_LOCK_FILE, InstanceLock } from '@infrastructure/app-db/instanceLock';

import { removeTempDirs, tempDir } from './temp-dirs.ts';

const held: InstanceLock[] = [];
const locked: string[] = [];

function acquire(dir: string): ReturnType<typeof InstanceLock.acquire> {
  const result = InstanceLock.acquire(dir);
  if (result.ok) held.push(result.value);
  return result;
}

afterEach(() => {
  for (const lock of held.splice(0)) lock.release();
  for (const dir of locked.splice(0)) chmodSync(dir, 0o700);
  removeTempDirs();
});

describe('InstanceLock', () => {
  it('lets only one owner hold a data folder and frees it on release', () => {
    const dir = tempDir();
    const first = acquire(dir);

    expect(first.ok).toBe(true);
    expect(acquire(dir)).toEqual({ ok: false, error: { code: 'held' } });
    if (!first.ok) return;
    first.value.release();
    expect(first.value.held).toBe(false);
    expect(acquire(dir).ok).toBe(true);
  });

  // Categoría: concurrencia. Reproduce en un solo proceso el intercalado que hacía perder a los dos core que llegaban a
  // la vez: el otro core todavía tiene el bloqueo compartido que toma al abrir el archivo de bloqueo, antes de su propia
  // toma. Quien llega no puede perder por eso: la toma pide un solo byte de escritura, que un lector no retiene.
  it('takes the lock while another connection is only reading the lock file', () => {
    const dir = tempDir();
    const creator = InstanceLock.acquire(dir);
    if (!creator.ok) throw new Error('lock not taken');
    creator.value.release();
    const reader = new Sqlite(join(dir, INSTANCE_LOCK_FILE), { fileMustExist: true, timeout: 0 });
    try {
      reader.exec('BEGIN');
      reader.prepare('SELECT count(*) FROM sqlite_master').get();

      expect(acquire(dir).ok).toBe(true);
    } finally {
      reader.close();
    }
  });

  it('releases twice without failing', () => {
    const lock = acquire(tempDir());
    if (!lock.ok) throw new Error('lock not taken');
    lock.value.release();

    expect(() => {
      lock.value.release();
    }).not.toThrow();
  });

  it('creates a missing data folder for the owner only, and leaves just the lock file in it', () => {
    const dir = join(tempDir(), 'nested', 'data');

    expect(acquire(dir).ok).toBe(true);
    expect(statSync(dir).mode & 0o777).toBe(0o700);
    expect(statSync(join(dir, INSTANCE_LOCK_FILE)).mode & 0o777).toBe(0o600);
    expect(readdirSync(dir)).toEqual([INSTANCE_LOCK_FILE]);
  });

  it('does not lock through a symbolic link', () => {
    const dir = tempDir();
    const target = join(tempDir(), 'elsewhere.lock');
    writeFileSync(target, '');
    symlinkSync(target, join(dir, INSTANCE_LOCK_FILE));

    expect(acquire(dir)).toEqual({ ok: false, error: { code: 'unsafe_path' } });
  });

  it('reports a data folder that cannot be written', () => {
    const dir = tempDir();
    writeFileSync(join(dir, INSTANCE_LOCK_FILE), '');
    chmodSync(dir, 0o500);
    locked.push(dir);

    expect(acquire(dir)).toEqual({ ok: false, error: { code: 'read_only' } });
  });

  it('reports a data folder path that is a file', () => {
    const file = join(tempDir(), 'not-a-folder');
    writeFileSync(file, '');

    const result = acquire(file);

    expect(result.ok).toBe(false);
    expect(!result.ok && result.error.code).toBe('open_failed');
  });
});

describe('sweepOrphanSnapshots', () => {
  function folderWithLeftovers(): { dir: string; db: string; orphans: string[]; kept: string[] } {
    const dir = tempDir();
    const db = join(dir, 'dbmigrator.db');
    const orphans = [`dbmigrator.db.bak-0.tmp-${randomUUID()}`, `dbmigrator.db.bak-12.tmp-${randomUUID()}`];
    const kept = [
      'dbmigrator.db',
      'dbmigrator.db.bak-0',
      `dbmigrator.db.bak-0.tmp-${randomUUID()}.extra`,
      `dbmigrator.db.bak-x.tmp-${randomUUID()}`,
      `other.db.bak-0.tmp-${randomUUID()}`,
      'dbmigrator.db.bak-0.tmp-not-a-uuid',
    ];
    for (const name of [...orphans, ...kept]) writeFileSync(join(dir, name), 'x');
    return { dir, db, orphans, kept };
  }

  it('removes only the temporaries of an interrupted backup while the lock is held', () => {
    const { dir, db, orphans, kept } = folderWithLeftovers();
    const lock = acquire(dir);
    if (!lock.ok) throw new Error('lock not taken');

    expect(sweepOrphanSnapshots(lock.value, db)).toEqual({ ok: true, value: orphans.length });
    for (const name of orphans) expect(existsSync(join(dir, name))).toBe(false);
    for (const name of kept) expect(existsSync(join(dir, name))).toBe(true);
  });

  it('leaves a folder or a link named like a temporary alone', () => {
    const dir = tempDir();
    const folder = join(dir, `dbmigrator.db.bak-0.tmp-${randomUUID()}`);
    mkdirSync(folder);
    const link = join(dir, `dbmigrator.db.bak-1.tmp-${randomUUID()}`);
    const target = join(tempDir(), 'target');
    writeFileSync(target, 'keep');
    symlinkSync(target, link);
    const lock = acquire(dir);
    if (!lock.ok) throw new Error('lock not taken');

    expect(sweepOrphanSnapshots(lock.value, join(dir, 'dbmigrator.db'))).toEqual({ ok: true, value: 0 });
    expect(existsSync(folder)).toBe(true);
    expect(existsSync(link)).toBe(true);
  });

  it('refuses to sweep with a released lock, and touches nothing', () => {
    const { dir, db, orphans } = folderWithLeftovers();
    const lock = acquire(dir);
    if (!lock.ok) throw new Error('lock not taken');
    lock.value.release();

    expect(sweepOrphanSnapshots(lock.value, db)).toEqual({ ok: false, error: { code: 'sweep_failed' } });
    for (const name of orphans) expect(existsSync(join(dir, name))).toBe(true);
  });

  it('reports a folder it cannot read instead of throwing', () => {
    const dir = tempDir();
    const lock = acquire(dir);
    if (!lock.ok) throw new Error('lock not taken');

    expect(sweepOrphanSnapshots(lock.value, join(dir, 'missing', 'dbmigrator.db'))).toEqual({
      ok: false,
      error: { code: 'sweep_failed' },
    });
  });
});
