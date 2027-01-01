// Apertura y migración de la App DB contra archivos reales (001 T042, §14, §26.1 paso 4, §26.3, historia 6):
// creación solo para el dueño con los PRAGMA de §14, copia `.bak-<versión>` antes de migrar, migración fallida que
// deja la base intacta, *downgrade* y archivos ajenos que no se tocan.
import { chmodSync, existsSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import type { AppDbMigration } from '@infrastructure/app-db/AppDbMigration';
import { FOUNDATION_MIGRATIONS } from '@infrastructure/app-db/migrations/foundation';
import { openAppDb, type AppDbOptions, type OpenedAppDb } from '@infrastructure/app-db/openAppDb';

import {
  digest,
  failingMigration,
  foundationPlus,
  listDir,
  raw,
  rawVersion,
  removeTempDirs,
  tableMigration,
  tableNames,
  tempDbPath,
  tempDir,
} from './app-db-fixtures.ts';

const IS_WINDOWS = process.platform === 'win32';
const OWNER_ONLY = IS_WINDOWS ? 0o666 : 0o600;
const opened: OpenedAppDb[] = [];

afterEach(() => {
  for (const db of opened.splice(0)) if (db.connection.open) db.connection.close();
  removeTempDirs();
});

function open(options: AppDbOptions): ReturnType<typeof openAppDb> {
  const result = openAppDb(options);
  if (result.ok) opened.push(result.value);
  return result;
}

function openOk(options: AppDbOptions): OpenedAppDb {
  const result = open(options);
  if (!result.ok) throw new Error(`openAppDb failed: ${JSON.stringify(result.error)}`);
  return result.value;
}

function closeAll(): void {
  for (const db of opened.splice(0)) db.connection.close();
}

describe('openAppDb on a new file', () => {
  it('creates the file for the owner only, with WAL, foreign keys and the foundation tables, and no backup', () => {
    const path = tempDbPath();
    const db = openOk({ path, migrations: FOUNDATION_MIGRATIONS });
    db.connection.prepare("INSERT INTO settings VALUES ('k', 'v', '2027-01-01T00:00:00.000Z')").run();

    expect(db.version).toBe(1);
    expect(db.backup).toBeNull();
    expect(db.connection.pragma('journal_mode', { simple: true })).toBe('wal');
    expect(db.connection.pragma('foreign_keys', { simple: true })).toBe(1);
    expect(db.connection.pragma('synchronous', { simple: true })).toBe(2);
    expect(tableNames(path)).toEqual(['drafts', 'schema_version', 'settings']);
    for (const file of [path, `${path}-wal`, `${path}-shm`]) expect(statSync(file).mode & 0o777).toBe(OWNER_ONLY);
    expect(listDir(join(path, '..'))).toEqual(['dbmigrator.db', 'dbmigrator.db-shm', 'dbmigrator.db-wal']);
  });

  it('with an empty migration list leaves an empty database at version 0', () => {
    const path = tempDbPath();
    const db = openOk({ path, migrations: [] });

    expect(db.version).toBe(0);
    expect(tableNames(path)).toEqual([]);
  });

  it('keeps a new database empty when the first migration fails, so the next start begins from scratch', () => {
    const path = tempDbPath();
    const result = open({ path, migrations: [failingMigration(1)] });

    expect(result).toEqual({ ok: false, error: { code: 'migration_failed', version: 1 } });
    expect(tableNames(path)).toEqual([]);
    expect(listDir(join(path, '..')).filter((name) => name.includes('.bak'))).toEqual([]);
    expect(openOk({ path, migrations: FOUNDATION_MIGRATIONS }).version).toBe(1);
  });

  it('tightens the permissions of an existing database that others could read', () => {
    const path = tempDbPath();
    openOk({ path, migrations: FOUNDATION_MIGRATIONS });
    closeAll();
    chmodSync(path, 0o644);
    openOk({ path, migrations: FOUNDATION_MIGRATIONS });

    expect(statSync(path).mode & 0o777).toBe(OWNER_ONLY);
  });
});

describe('openAppDb on an existing database', () => {
  it('opens a database that is up to date without copying it', () => {
    const path = tempDbPath();
    openOk({ path, migrations: FOUNDATION_MIGRATIONS });
    closeAll();
    const again = openOk({ path, migrations: FOUNDATION_MIGRATIONS });

    expect(again).toMatchObject({ version: 1, backup: null });
    expect(listDir(join(path, '..')).some((name) => name.includes('.bak'))).toBe(false);
  });

  it('copies the database to .bak-<version> before migrating, with the data still in the WAL', () => {
    const path = tempDbPath();
    const first = openOk({ path, migrations: FOUNDATION_MIGRATIONS });
    first.connection.prepare("INSERT INTO settings VALUES ('theme', 'dark', '2027-01-01T00:00:00.000Z')").run();
    // La primera conexión sigue abierta: la fila está en el -wal, sin checkpoint al archivo principal.
    const next = openOk({ path, migrations: foundationPlus(tableMigration, tableMigration) });

    expect(next).toMatchObject({ version: 3, backup: `${path}.bak-1` });
    expect(rawVersion(`${path}.bak-1`)).toBe(1);
    expect(tableNames(`${path}.bak-1`)).toEqual(['drafts', 'schema_version', 'settings']);
    const backup = raw(`${path}.bak-1`, true);
    expect(backup.prepare('SELECT value FROM settings WHERE key = ?').pluck().get('theme')).toBe('dark');
    backup.close();
    expect(statSync(`${path}.bak-1`).mode & 0o777).toBe(OWNER_ONLY);
    expect(tableNames(path)).toEqual(['drafts', 'schema_version', 'settings', 't2', 't3']);
  });

  it('leaves the failed migration undone, the earlier ones applied and the backup of the starting version', () => {
    const path = tempDbPath();
    openOk({ path, migrations: FOUNDATION_MIGRATIONS });
    closeAll();
    const result = open({ path, migrations: foundationPlus(tableMigration, failingMigration) });

    expect(result).toEqual({ ok: false, error: { code: 'migration_failed', version: 3 } });
    expect(rawVersion(path)).toBe(2);
    expect(tableNames(path)).not.toContain('half_done');
    expect(rawVersion(`${path}.bak-1`)).toBe(1);
  });

  it('retries after a failed attempt, replacing the earlier backup of the same version with a complete copy', () => {
    const path = tempDbPath();
    openOk({ path, migrations: FOUNDATION_MIGRATIONS });
    closeAll();
    expect(open({ path, migrations: foundationPlus(failingMigration) }).ok).toBe(false);
    // Lo que dejó un corte de luz a mitad de la copia: un temporal a medias, que no se confunde con la copia.
    writeFileSync(`${path}.bak-1.tmp-stale`, 'partial');
    const retried = openOk({ path, migrations: foundationPlus(tableMigration) });

    expect(retried).toMatchObject({ version: 2, backup: `${path}.bak-1` });
    expect(rawVersion(`${path}.bak-1`)).toBe(1);
    expect(listDir(join(path, '..')).filter((name) => name.includes('.tmp-'))).toEqual([
      'dbmigrator.db.bak-1.tmp-stale',
    ]);
  });

  it('does not modify a database from a newer app (downgrade) and says which versions are involved', () => {
    const path = tempDbPath();
    openOk({ path, migrations: foundationPlus(tableMigration) });
    closeAll();
    const before = digest(path);
    const result = open({ path, migrations: FOUNDATION_MIGRATIONS });

    expect(result).toEqual({ ok: false, error: { code: 'newer_schema', found: 2, supported: 1 } });
    expect(digest(path)).toBe(before);
    // La conexión de solo lectura puede dejar el -wal y el -shm de WAL, pero sin ninguna página escrita.
    expect(existsSync(`${path}-wal`) ? statSync(`${path}-wal`).size : 0).toBe(0);
    expect(listDir(join(path, '..')).some((name) => name.includes('.bak'))).toBe(false);
  });

  it('does not touch a newer database even when its permissions are loose', () => {
    const path = tempDbPath();
    openOk({ path, migrations: foundationPlus(tableMigration) });
    closeAll();
    chmodSync(path, 0o644);
    open({ path, migrations: FOUNDATION_MIGRATIONS });

    expect(statSync(path).mode & 0o777).toBe(IS_WINDOWS ? 0o666 : 0o644);
  });

  it('accepts a database at version 0 and migrates it, copying it first', () => {
    const path = tempDbPath();
    const db = raw(path);
    db.exec('CREATE TABLE schema_version (version INTEGER NOT NULL); INSERT INTO schema_version VALUES (0);');
    db.close();

    expect(openOk({ path, migrations: FOUNDATION_MIGRATIONS })).toMatchObject({ version: 1, backup: `${path}.bak-0` });
  });
});

describe('openAppDb rejects what it must not touch', () => {
  it('rejects a file that is not SQLite and leaves it as it was', () => {
    const path = tempDbPath();
    writeFileSync(path, 'this is not a database, just some text that is long enough to have a header '.repeat(20));
    const before = digest(path);

    expect(open({ path, migrations: FOUNDATION_MIGRATIONS })).toEqual({ ok: false, error: { code: 'not_a_database' } });
    expect(digest(path)).toBe(before);
  });

  it('rejects a SQLite file that is not an App DB and leaves it as it was', () => {
    const path = tempDbPath();
    const db = raw(path);
    db.exec('CREATE TABLE customers (id INTEGER PRIMARY KEY)');
    db.close();
    const before = digest(path);

    expect(open({ path, migrations: FOUNDATION_MIGRATIONS })).toEqual({
      ok: false,
      error: { code: 'unrecognized_database' },
    });
    expect(digest(path)).toBe(before);
  });

  it('rejects a symbolic link instead of following it', () => {
    const dir = tempDir();
    const target = join(dir, 'elsewhere.db');
    openOk({ path: target, migrations: FOUNDATION_MIGRATIONS });
    closeAll();
    const path = join(dir, 'dbmigrator.db');
    symlinkSync(target, path);

    expect(open({ path, migrations: FOUNDATION_MIGRATIONS })).toEqual({ ok: false, error: { code: 'unsafe_path' } });
  });

  it('rejects a read-only database without writing it', () => {
    const path = tempDbPath();
    openOk({ path, migrations: FOUNDATION_MIGRATIONS });
    closeAll();
    chmodSync(path, 0o400);
    const before = digest(path);

    expect(open({ path, migrations: foundationPlus(tableMigration) })).toEqual({
      ok: false,
      error: { code: 'read_only' },
    });
    expect(digest(path)).toBe(before);
  });

  it('rejects a migration list with gaps before creating anything', () => {
    const path = tempDbPath();
    const result = open({ path, migrations: [...FOUNDATION_MIGRATIONS, tableMigration(3)] });

    expect(result).toEqual({ ok: false, error: { code: 'invalid_migrations', index: 1 } });
    expect(existsSync(path)).toBe(false);
  });

  it('stops before copying when the signal is already aborted, and leaves the database at its version', () => {
    const path = tempDbPath();
    openOk({ path, migrations: FOUNDATION_MIGRATIONS });
    closeAll();
    const result = open({ path, migrations: foundationPlus(tableMigration), signal: AbortSignal.abort() });

    expect(result).toEqual({ ok: false, error: { code: 'aborted' } });
    expect(rawVersion(path)).toBe(1);
    expect(existsSync(`${path}.bak-1`)).toBe(false);
  });

  it('stops between migrations when the signal fires during one, keeping the finished ones', () => {
    const path = tempDbPath();
    const controller = new AbortController();
    const abortingMigration = (version: number): AppDbMigration => ({
      ...tableMigration(version),
      up: (db: Parameters<ReturnType<typeof tableMigration>['up']>[0]) => {
        tableMigration(version).up(db);
        controller.abort();
      },
    });
    const result = open({
      path,
      migrations: foundationPlus(abortingMigration, tableMigration),
      signal: controller.signal,
    });

    expect(result).toEqual({ ok: false, error: { code: 'aborted' } });
    expect(rawVersion(path)).toBe(2);
  });
});
