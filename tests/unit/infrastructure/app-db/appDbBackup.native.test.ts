// Copia `.bak-<versión>` (001 T042, §26.1 paso 4): instantánea consistente con WAL en un temporal solo del dueño,
// publicada con un `rename`; si algo falla, el temporal no queda y la copia anterior sigue entera.
import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { backupPath, discard, publishSnapshot, takeSnapshot } from '@infrastructure/app-db/appDbBackup';
import { FOUNDATION_MIGRATIONS } from '@infrastructure/app-db/migrations/foundation';
import { openAppDb } from '@infrastructure/app-db/openAppDb';

import { digest, listDir, raw, rawVersion, removeTempDirs, tempDbPath } from './app-db-fixtures.ts';

const OWNER_ONLY = process.platform === 'win32' ? 0o666 : 0o600;

afterEach(removeTempDirs);

function migrated(): { readonly path: string; readonly close: () => void; readonly db: ReturnType<typeof raw> } {
  const path = tempDbPath();
  const opened = openAppDb({ path, migrations: FOUNDATION_MIGRATIONS });
  if (!opened.ok) throw new Error('setup failed');
  return { path, db: opened.value.connection, close: () => opened.value.connection.close() };
}

describe('backupPath', () => {
  it('names the copy after the version the database has when it is copied', () => {
    expect(backupPath('/data/dbmigrator.db', 3)).toBe('/data/dbmigrator.db.bak-3');
  });
});

describe('takeSnapshot and publishSnapshot', () => {
  it('copies committed rows that are still only in the WAL, for the owner only', () => {
    const { path, db, close } = migrated();
    db.prepare("INSERT INTO settings VALUES ('lang', 'es-AR', '2027-01-01T00:00:00.000Z')").run();
    const snapshot = takeSnapshot(db, backupPath(path, 1));
    if (!snapshot.ok) throw new Error('snapshot failed');

    expect(statSync(snapshot.value.temp).mode & 0o777).toBe(OWNER_ONLY);
    expect(existsSync(`${path}.bak-1`)).toBe(false);
    expect(publishSnapshot(snapshot.value)).toEqual({ ok: true, value: `${path}.bak-1` });
    expect(existsSync(snapshot.value.temp)).toBe(false);
    const copy = raw(`${path}.bak-1`, true);
    expect(copy.prepare('SELECT value FROM settings').pluck().get()).toBe('es-AR');
    copy.close();
    close();
  });

  it('replaces an earlier copy of the same version in one rename', () => {
    const { path, db, close } = migrated();
    writeFileSync(`${path}.bak-1`, 'an earlier copy');
    const snapshot = takeSnapshot(db, backupPath(path, 1));
    if (!snapshot.ok) throw new Error('snapshot failed');

    expect(publishSnapshot(snapshot.value).ok).toBe(true);
    expect(rawVersion(`${path}.bak-1`)).toBe(1);
    close();
  });

  it('fails without leaving the temporary file when the copy cannot be written, and keeps the earlier copy', () => {
    const { path, db, close } = migrated();
    db.exec('BEGIN');
    // VACUUM no corre dentro de una transacción: la copia falla como fallaría con el disco lleno.
    const result = takeSnapshot(db, backupPath(path, 1));
    db.exec('ROLLBACK');

    expect(result).toEqual({ ok: false, error: { code: 'backup_failed', storageCode: 'SQLITE_ERROR' } });
    expect(listDir(join(path, '..')).some((name) => name.includes('.tmp-'))).toBe(false);
    close();
  });

  it('fails without leaving the temporary file when the final name cannot be replaced', () => {
    const { path, db, close } = migrated();
    mkdirSync(`${path}.bak-1`);
    writeFileSync(join(`${path}.bak-1`, 'inside'), 'x');
    const snapshot = takeSnapshot(db, backupPath(path, 1));
    if (!snapshot.ok) throw new Error('snapshot failed');

    expect(publishSnapshot(snapshot.value)).toMatchObject({ ok: false, error: { code: 'backup_failed' } });
    expect(existsSync(snapshot.value.temp)).toBe(false);
    expect(statSync(`${path}.bak-1`).isDirectory()).toBe(true);
    close();
  });

  it('fails when the backup folder cannot be written', () => {
    const { path, db, close } = migrated();

    expect(takeSnapshot(db, join(path, 'missing-folder', 'x.bak-1'))).toMatchObject({
      ok: false,
      error: { code: 'backup_failed', storageCode: 'ENOTDIR' },
    });
    close();
  });

  it('discard removes only the temporary file, and does nothing if it is already gone', () => {
    const { path, db, close } = migrated();
    const snapshot = takeSnapshot(db, backupPath(path, 1));
    if (!snapshot.ok) throw new Error('snapshot failed');
    writeFileSync(`${path}.bak-1`, 'keep me');
    const kept = digest(`${path}.bak-1`);
    discard(snapshot.value);
    discard(snapshot.value);

    expect(existsSync(snapshot.value.temp)).toBe(false);
    expect(digest(`${path}.bak-1`)).toBe(kept);
    close();
  });
});
