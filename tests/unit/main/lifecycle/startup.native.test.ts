// Arranque y cierre ordenados de core (001 T041 y T043, §26.1, §26.3, §26.6, historia 6 escenarios 1 a 3): core crea la
// carpeta de datos, migra la App DB con su copia, la toma en exclusiva y recién entonces atiende pedidos; si un paso
// falla, deshace lo hecho en orden inverso, el shell recibe un solo StartupFailed con el paso (y la condición, si la hay)
// y core sale con 2 sin lanzar engine. Un cierre pedido durante el arranque termina con 0 y sin StartupFailed.
import { randomUUID } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import Sqlite, { type Database } from 'better-sqlite3';

import { holdAppDb } from '@infrastructure/app-db/heldAppDb';
import { FOUNDATION_MIGRATIONS } from '@infrastructure/app-db/migrations/foundation';
import { openAppDb } from '@infrastructure/app-db/openAppDb';
import { APP_DB_FILE_NAME } from '@main/lifecycle/startup';
import type { CoreReply, StartupFailure } from '@main/shell-protocol';

import { digest, raw, rawVersion } from '../../infrastructure/app-db/app-db-fixtures.ts';
import { coreArgs, ENGINE_ENTRY, freshDataDir } from '../../../support/sidecar-process.ts';
import { startInProcess, type ShellMessage } from './in-process-core.ts';

const GET_INFO: ShellMessage = { type: 'Request', payload: { channel: 'app:getInfo', request: {} } };
const SHUTDOWN: ShellMessage = { type: 'Shutdown', payload: {} };
// Un Node que no existe: si core llegara a lanzar engine, lo diría con «engine did not start».
const NO_NODE = '/nonexistent/node';
const locked: string[] = [];
const holders: Database[] = [];

afterEach(() => {
  for (const db of holders.splice(0)) db.close();
  for (const dir of locked.splice(0)) chmodSync(dir, 0o700);
});

function failure(payload: StartupFailure): CoreReply[] {
  return [{ protocolVersion: 1, messageId: expect.any(String) as string, type: 'StartupFailed', payload }];
}

// Dice si la App DB quedó libre: otra conexión puede tomarla en exclusiva.
function isFree(dir: string): boolean {
  const path = join(dir, APP_DB_FILE_NAME);
  if (!existsSync(path)) return true;
  const db = new Sqlite(path, { fileMustExist: true, timeout: 0 });
  try {
    return holdAppDb(db).ok;
  } finally {
    db.close();
  }
}

// Otro dueño con la App DB de `dir` abierta, migrada y tomada, como la deja el arranque de core.
function holdAsOtherOwner(dir: string): void {
  const opened = openAppDb({ path: join(dir, APP_DB_FILE_NAME), migrations: FOUNDATION_MIGRATIONS, busyTimeoutMs: 0 });
  if (!opened.ok) throw new Error(opened.error.code);
  holders.push(opened.value.connection);
  const held = holdAppDb(opened.value.connection);
  if (!held.ok) throw new Error(held.error.code);
}

// App DB en la versión 0 con una tabla que choca con la migración 1: la migración falla.
function conflictingDb(dir: string): string {
  const path = join(dir, APP_DB_FILE_NAME);
  const db = raw(path);
  db.exec('CREATE TABLE schema_version (version INTEGER NOT NULL); INSERT INTO schema_version VALUES (0);');
  db.exec("CREATE TABLE settings (x TEXT); INSERT INTO settings VALUES ('kept');");
  db.close();
  return path;
}

async function failedStartup(dir: string): Promise<{ code: number; replies: CoreReply[]; stderr: string }> {
  return startInProcess(coreArgs(ENGINE_ENTRY, dir), { execPath: NO_NODE, early: [GET_INFO] }).finish();
}

describe('core startup', () => {
  it('creates a missing data folder, migrates the App DB and answers a request sent before it was ready', async () => {
    const dir = join(freshDataDir(), 'missing', 'data');
    const core = startInProcess(coreArgs(ENGINE_ENTRY, dir), { early: [GET_INFO, SHUTDOWN] });

    const { code, replies } = await core.finish();

    expect(code).toBe(0);
    expect(replies).toMatchObject([{ type: 'Response', payload: { result: { ok: true } } }]);
    expect(rawVersion(join(dir, APP_DB_FILE_NAME))).toBe(1);
    expect(isFree(dir)).toBe(true);
  });

  it('fails a migration without touching the base, keeps the .bak copy and never launches engine', async () => {
    const dir = freshDataDir();
    const path = conflictingDb(dir);

    const { code, replies, stderr } = await failedStartup(dir);

    expect(code).toBe(2);
    expect(replies).toEqual(failure({ code: 'app_db_migration_failed' }));
    expect(existsSync(`${path}.bak-0`)).toBe(true);
    expect(rawVersion(path)).toBe(0);
    const check = raw(path, true);
    expect(check.prepare('SELECT x FROM settings').pluck().get()).toBe('kept');
    check.close();
    expect(stderr).not.toContain('engine did not start');
    expect(stderr).not.toContain(dir);
  });

  it('undoes in reverse when a later step fails: the App DB is free and the logs say why', async () => {
    const dir = freshDataDir();
    conflictingDb(dir);

    await failedStartup(dir);

    expect(isFree(dir)).toBe(true);
    const logs = join(dir, 'logs');
    const [file] = readdirSync(logs).filter((name) => name.startsWith('core-'));
    const log = readFileSync(join(logs, file ?? ''), 'utf8');
    expect(log).toContain('"msg":"core startup failed"');
    expect(log).toContain('"phase":"app_db_migration_failed"');
    expect(log).not.toContain(dir);
  });

  it('does not modify an App DB from a newer app (downgrade) and says so', async () => {
    const dir = freshDataDir();
    const path = join(dir, APP_DB_FILE_NAME);
    const db = raw(path);
    db.exec('CREATE TABLE schema_version (version INTEGER NOT NULL); INSERT INTO schema_version VALUES (99);');
    db.close();
    const before = digest(path);

    const { code, replies } = await failedStartup(dir);

    expect(code).toBe(2);
    expect(replies).toEqual(failure({ code: 'app_db_newer' }));
    expect(digest(path)).toBe(before);
    expect(readdirSync(dir).filter((name) => name.includes('.bak-'))).toEqual([]);
  });

  it('reports a damaged App DB without writing it', async () => {
    const dir = freshDataDir();
    const path = join(dir, APP_DB_FILE_NAME);
    writeFileSync(path, 'this is not a SQLite database'.repeat(200));
    const before = digest(path);

    const { replies } = await failedStartup(dir);

    expect(replies).toEqual(failure({ code: 'app_db_damaged' }));
    expect(digest(path)).toBe(before);
  });

  it('reports a data folder it cannot write as data_dir_unavailable with no_permission', async () => {
    const dir = freshDataDir();
    chmodSync(dir, 0o500);
    locked.push(dir);

    const { code, replies } = await failedStartup(dir);

    expect(code).toBe(2);
    expect(replies).toEqual(failure({ code: 'data_dir_unavailable', condition: 'no_permission' }));
  });

  it('reports a data folder path that is a file as data_dir_unavailable', async () => {
    const file = join(freshDataDir(), 'a-file');
    writeFileSync(file, '');

    expect((await failedStartup(file)).replies).toEqual(failure({ code: 'data_dir_unavailable' }));
  });

  it('refuses a second core on a held App DB and leaves its files alone', async () => {
    const dir = freshDataDir();
    holdAsOtherOwner(dir);
    const orphan = join(dir, `${APP_DB_FILE_NAME}.bak-0.tmp-${randomUUID()}`);
    writeFileSync(orphan, 'being written by the other core');
    const before = digest(join(dir, APP_DB_FILE_NAME));

    const { code, replies } = await failedStartup(dir);

    expect(code).toBe(2);
    expect(replies).toEqual(failure({ code: 'already_running' }));
    expect(existsSync(orphan)).toBe(true);
    expect(digest(join(dir, APP_DB_FILE_NAME))).toBe(before);
  });

  it('sweeps the temporaries of an interrupted backup once it holds the App DB, and keeps the real copies', async () => {
    const dir = freshDataDir();
    const orphan = join(dir, `${APP_DB_FILE_NAME}.bak-0.tmp-${randomUUID()}`);
    const backup = join(dir, `${APP_DB_FILE_NAME}.bak-0`);
    writeFileSync(orphan, 'x');
    writeFileSync(backup, 'x');

    const { code } = await startInProcess(coreArgs(ENGINE_ENTRY, dir), { early: [SHUTDOWN] }).finish();

    expect(code).toBe(0);
    expect(existsSync(orphan)).toBe(false);
    expect(existsSync(backup)).toBe(true);
  });

  it('answers invalid arguments with invalid_arguments and touches no folder', async () => {
    const { code, replies, stderr } = await startInProcess(['--password=hunter2']).finish();

    expect(code).toBe(2);
    expect(replies).toEqual(failure({ code: 'invalid_arguments' }));
    expect(stderr).not.toContain('hunter2');
  });
});

describe('core close during startup', () => {
  it('closes in order with 0 and no StartupFailed when stdin ends before startup finishes', async () => {
    const dir = freshDataDir();

    const { code, replies } = await startInProcess(coreArgs(ENGINE_ENTRY, dir), { endInputEarly: true }).finish();

    expect(code).toBe(0);
    expect(replies).toEqual([]);
    expect(isFree(dir)).toBe(true);
  });

  it('closes once when Shutdown arrives twice', async () => {
    const dir = freshDataDir();

    const { code, stderr } = await startInProcess(coreArgs(ENGINE_ENTRY, dir), {
      early: [SHUTDOWN, SHUTDOWN],
    }).finish();

    expect(code).toBe(0);
    expect(stderr).not.toContain('core shutdown step');
    expect(isFree(dir)).toBe(true);
  });

  it('stops before touching the folder when the close was requested before startup', async () => {
    const dir = join(freshDataDir(), 'data');
    mkdirSync(dir);

    const core = startInProcess(coreArgs(ENGINE_ENTRY, dir), { signal: AbortSignal.abort(), execPath: NO_NODE });
    const { code, replies, stderr } = await core.finish();

    expect(code).toBe(0);
    expect(replies).toEqual([]);
    expect(readdirSync(dir)).toEqual([]);
    expect(stderr).not.toContain('engine did not start');
  });
});
