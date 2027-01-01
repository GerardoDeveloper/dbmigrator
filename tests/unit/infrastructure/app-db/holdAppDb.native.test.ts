// Bloqueo de la App DB misma (001 T043, historia 6 escenario 1): con la conexión de core tomada en exclusiva, ninguna
// otra conexión abre la base, ni de solo lectura, aunque el archivo de bloqueo de la carpeta se haya borrado; la propia
// conexión sigue leyendo, escribiendo, en WAL y copiando con VACUUM INTO; al cerrarla, la base queda libre. Un fallo al
// tomarla, aun con un ROLLBACK que lanza, vuelve como Result.
import { existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';

import Sqlite, { type Database } from 'better-sqlite3';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { holdAppDb, INSTANCE_LOCK_FILE, InstanceLock } from '@infrastructure/app-db/instanceLock';

import { removeTempDirs, tempDir } from './temp-dirs.ts';

const open: Database[] = [];
const locks: InstanceLock[] = [];

afterEach(() => {
  vi.restoreAllMocks();
  for (const db of open.splice(0)) if (db.open) db.close();
  for (const lock of locks.splice(0)) lock.release();
  removeTempDirs();
});

function sqliteError(code: string): Error {
  return Object.assign(new Error('simulated'), { code });
}

function connect(path: string, readonly = false): Database {
  const db = new Sqlite(path, { readonly, fileMustExist: readonly, timeout: 0 });
  open.push(db);
  return db;
}

// Carpeta tomada y App DB en WAL con una tabla, como la deja openAppDb.
function heldFolder(): { lock: InstanceLock; path: string; db: Database } {
  const dir = tempDir();
  const lock = InstanceLock.acquire(dir);
  if (!lock.ok) throw new Error(lock.error.code);
  locks.push(lock.value);
  const path = join(dir, 'dbmigrator.db');
  const db = connect(path);
  db.pragma('journal_mode = WAL');
  db.exec('CREATE TABLE t (x INTEGER)');
  return { lock: lock.value, path, db };
}

// Código con que falla leer la base desde otra conexión, o `readable`.
function otherAccess(path: string, readonly: boolean): string {
  try {
    connect(path, readonly).prepare('SELECT count(*) FROM t').get();
    return 'readable';
  } catch (error) {
    return error instanceof Error && 'code' in error ? String(error.code) : 'unknown';
  }
}

describe('holdAppDb', () => {
  it('keeps every other connection out, even read-only, while the owner keeps working in WAL', () => {
    const { lock, path, db } = heldFolder();

    expect(holdAppDb(lock, db)).toEqual({ ok: true, value: undefined });

    expect(otherAccess(path, true)).toBe('SQLITE_BUSY');
    expect(otherAccess(path, false)).toBe('SQLITE_BUSY');
    db.exec('INSERT INTO t VALUES (1)');
    expect(db.pragma('journal_mode', { simple: true })).toBe('wal');
    const copy = join(path, '..', 'copy.db');
    db.prepare('VACUUM INTO ?').run(copy);
    expect(existsSync(copy)).toBe(true);
  });

  it('still keeps the base when the lock file is deleted', () => {
    const { lock, path, db } = heldFolder();
    expect(holdAppDb(lock, db).ok).toBe(true);

    rmSync(join(path, '..', INSTANCE_LOCK_FILE));

    expect(otherAccess(path, true)).toBe('SQLITE_BUSY');
  });

  it('frees the base when the owner closes its connection', () => {
    const { lock, path, db } = heldFolder();
    expect(holdAppDb(lock, db).ok).toBe(true);

    db.close();

    expect(otherAccess(path, true)).toBe('readable');
  });

  it('reports held and leaves no transaction open when another connection is writing', () => {
    const { lock, path, db } = heldFolder();
    const rival = connect(path);
    rival.exec('BEGIN IMMEDIATE');

    expect(holdAppDb(lock, db)).toEqual({ ok: false, error: { code: 'held' } });
    expect(db.inTransaction).toBe(false);
  });

  it('refuses to hold the base with a released folder lock, and touches nothing', () => {
    const { lock, path, db } = heldFolder();
    lock.release();

    expect(holdAppDb(lock, db)).toEqual({ ok: false, error: { code: 'open_failed' } });
    expect(otherAccess(path, true)).toBe('readable');
  });

  it('reports held and stays a Result when the ROLLBACK after the failure throws too', () => {
    const { lock, db } = heldFolder();
    const exec = db.exec.bind(db);
    vi.spyOn(db, 'exec').mockImplementation((sql: string) => {
      if (sql === 'COMMIT') throw sqliteError('SQLITE_BUSY');
      if (sql === 'ROLLBACK') throw sqliteError('SQLITE_IOERR');
      return exec(sql);
    });

    expect(holdAppDb(lock, db)).toEqual({ ok: false, error: { code: 'held' } });
  });

  it('reports a failure that is not a lock with its code, without throwing', () => {
    const { lock, db } = heldFolder();
    vi.spyOn(db, 'exec').mockImplementation(() => {
      throw sqliteError('SQLITE_IOERR_LOCK');
    });

    expect(holdAppDb(lock, db)).toEqual({
      ok: false,
      error: { code: 'open_failed', storageCode: 'SQLITE_IOERR_LOCK' },
    });
  });
});
