// App DB tomada en exclusiva (001 T043, historia 6 escenario 1), el único bloqueo de core: con la conexión de core
// tomada, ninguna otra conexión abre la base, ni de solo lectura, ni llegando por un enlace o una ruta escrita de otra
// forma, y otra apertura no la migra ni la copia; la propia conexión sigue leyendo, escribiendo, en WAL y copiando con
// VACUUM INTO; al cerrarla, la base queda libre. Un fallo al tomarla, aun con un ROLLBACK que lanza, vuelve como Result.
import { existsSync, mkdirSync, readdirSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';

import Sqlite, { type Database } from 'better-sqlite3';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { storageConditionOf } from '@infrastructure/app-db/AppDbOpenError';
import { HeldAppDb, holdAppDb } from '@infrastructure/app-db/heldAppDb';
import { FOUNDATION_MIGRATIONS } from '@infrastructure/app-db/migrations/foundation';
import { openAppDb } from '@infrastructure/app-db/openAppDb';

import { foundationPlus, tableMigration } from './app-db-fixtures.ts';
import { removeTempDirs, tempDir } from './temp-dirs.ts';

const open: Database[] = [];

afterEach(() => {
  vi.restoreAllMocks();
  for (const db of open.splice(0)) if (db.open) db.close();
  removeTempDirs();
});

function connect(path: string, readonly = false): Database {
  const db = new Sqlite(path, { readonly, fileMustExist: readonly, timeout: 0 });
  open.push(db);
  return db;
}

// App DB en WAL con una tabla, como la deja openAppDb.
function walDb(): { path: string; db: Database } {
  const path = join(tempDir(), 'dbmigrator.db');
  const db = connect(path);
  db.pragma('journal_mode = WAL');
  db.exec('CREATE TABLE t (x INTEGER)');
  return { path, db };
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

function sqliteError(code: string): Error {
  return Object.assign(new Error('simulated'), { code });
}

describe('holdAppDb', () => {
  it('keeps every other connection out, even read-only, while the owner keeps working in WAL', () => {
    const { path, db } = walDb();

    const held = holdAppDb(db);

    expect(held.ok && held.value.held).toBe(true);
    expect(held.ok && held.value.path).toBe(path);
    expect(otherAccess(path, true)).toBe('SQLITE_BUSY');
    expect(otherAccess(path, false)).toBe('SQLITE_BUSY');
    db.exec('INSERT INTO t VALUES (1)');
    expect(db.pragma('journal_mode', { simple: true })).toBe('wal');
    const copy = join(path, '..', 'copy.db');
    db.prepare('VACUUM INTO ?').run(copy);
    expect(existsSync(copy)).toBe(true);
  });

  it('frees the base when the owner closes its connection, and says it is no longer held', () => {
    const { path, db } = walDb();
    const held = holdAppDb(db);
    if (!held.ok) throw new Error(held.error.code);

    db.close();

    expect(held.value.held).toBe(false);
    expect(otherAccess(path, true)).toBe('readable');
  });

  it('reports held and leaves no transaction open when another connection is writing', () => {
    const { path, db } = walDb();
    const rival = connect(path);
    rival.exec('BEGIN IMMEDIATE');

    expect(holdAppDb(db)).toEqual({ ok: false, error: { code: 'held' } });
    expect(db.inTransaction).toBe(false);
  });

  it('reports held and stays a Result when the ROLLBACK after the failure throws too', () => {
    const { db } = walDb();
    const exec = db.exec.bind(db);
    vi.spyOn(db, 'exec').mockImplementation((sql: string) => {
      if (sql === 'COMMIT') throw sqliteError('SQLITE_BUSY');
      if (sql === 'ROLLBACK') throw sqliteError('SQLITE_IOERR');
      return exec(sql);
    });

    expect(holdAppDb(db)).toEqual({ ok: false, error: { code: 'held' } });
  });

  it('is the same operation through HeldAppDb.hold, the only way to get a HeldAppDb', () => {
    const { path, db } = walDb();

    const held = HeldAppDb.hold(db);

    expect(held.ok && held.value instanceof HeldAppDb).toBe(true);
    expect(otherAccess(path, true)).toBe('SQLITE_BUSY');
    expect(HeldAppDb.hold(connect(path))).toEqual({ ok: false, error: { code: 'held' } });
  });

  it('reports a failure that is not a lock with its code, without throwing', () => {
    const { db } = walDb();
    vi.spyOn(db, 'exec').mockImplementation(() => {
      throw sqliteError('SQLITE_IOERR_LOCK');
    });

    expect(holdAppDb(db)).toEqual({ ok: false, error: { code: 'open_failed', storageCode: 'SQLITE_IOERR_LOCK' } });
  });
});

describe('a held App DB against a second owner', () => {
  // Primer dueño como lo deja el arranque de core: App DB abierta y migrada, tomada, con una fila propia.
  function heldByFirstOwner(): { dir: string; path: string } {
    const dir = tempDir();
    const path = join(dir, 'dbmigrator.db');
    const opened = openAppDb({ path, migrations: FOUNDATION_MIGRATIONS, busyTimeoutMs: 0 });
    if (!opened.ok) throw new Error(opened.error.code);
    const db = opened.value.connection;
    open.push(db);
    const held = holdAppDb(db);
    if (!held.ok) throw new Error(held.error.code);
    db.exec('CREATE TABLE owner_data (x TEXT)');
    db.prepare('INSERT INTO owner_data VALUES (?)').run('del primer dueño');
    return { dir, path };
  }

  // Categoría: concurrencia / seguridad. El segundo no abre, no migra (con una migración pendiente) ni copia la base;
  // su apertura falla con la condición `locked` (el arranque lo traduce a `already_running`), y al cerrar el primero
  // la base está en su versión y con su fila.
  it('cannot open, migrate nor copy the base, and the first owner keeps its row', () => {
    const { dir, path } = heldByFirstOwner();

    const second = openAppDb({ path, migrations: foundationPlus(tableMigration), busyTimeoutMs: 0 });

    expect(second.ok ? 'opened' : storageConditionOf(second.error)).toBe('locked');
    expect(readdirSync(dir).filter((name) => name.includes('.bak-'))).toEqual([]);
    for (const db of open.splice(0)) db.close();
    const after = connect(path, true);
    expect(after.prepare('SELECT version FROM schema_version').all()).toEqual([
      { version: FOUNDATION_MIGRATIONS.length },
    ]);
    expect(after.prepare("SELECT count(*) AS n FROM sqlite_master WHERE name = 't2'").get()).toEqual({ n: 0 });
    expect(after.prepare('SELECT x FROM owner_data').all()).toEqual([{ x: 'del primer dueño' }]);
  });

  // Categoría: rutas. La misma base alcanzada por un enlace simbólico a la carpeta no es otra base.
  it('is held through a symbolic link to the same data folder', () => {
    const { dir } = heldByFirstOwner();
    const alias = join(tempDir(), 'alias');
    symlinkSync(dir, alias);

    const second = openAppDb({
      path: join(alias, 'dbmigrator.db'),
      migrations: FOUNDATION_MIGRATIONS,
      busyTimeoutMs: 0,
    });

    expect(second.ok ? 'opened' : storageConditionOf(second.error)).toBe('locked');
  });

  // Categoría: rutas. Lo mismo con `..` y barras repetidas.
  it('is held through a non-canonical spelling of the same data folder', () => {
    const { dir } = heldByFirstOwner();
    mkdirSync(join(dir, 'sub'));

    const second = openAppDb({
      path: `${dir}//sub/..//dbmigrator.db`,
      migrations: FOUNDATION_MIGRATIONS,
      busyTimeoutMs: 0,
    });

    expect(second.ok ? 'opened' : storageConditionOf(second.error)).toBe('locked');
  });
});
