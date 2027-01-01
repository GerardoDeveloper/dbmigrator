// Paso de almacenamiento del arranque (001 T041 y T043, §26.1 pasos 1 y 4): openStorage deja la App DB migrada, tomada
// y con su cierre apilado; con la App DB tomada por otro sigue intentando y al agotar los intentos dice already_running
// sin tocar nada; un error que no es un choque no se reintenta; con la señal ya disparada no toca la carpeta.
import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import Sqlite, { type Database } from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';

import { holdAppDb } from '@infrastructure/app-db/heldAppDb';
import { FOUNDATION_MIGRATIONS } from '@infrastructure/app-db/migrations/foundation';
import { openAppDb } from '@infrastructure/app-db/openAppDb';
import { APP_DB_FILE_NAME, openStorage, type StepContext } from '@main/lifecycle/storage';
import { UndoStack } from '@main/lifecycle/undo-stack';

import { RecordingLogger } from '../../../support/logger.ts';
import { freshDataDir } from '../../../support/sidecar-process.ts';

const holders: Database[] = [];

afterEach(() => {
  for (const db of holders.splice(0)) if (db.open) db.close();
});

function context(signal: AbortSignal = new AbortController().signal): StepContext {
  return { logger: new RecordingLogger(), teardown: new UndoStack(() => undefined), signal };
}

// Lo que ve otra conexión al leer la App DB: `SQLITE_BUSY` si alguien la tiene tomada.
function otherRead(dir: string): string {
  const db = new Sqlite(join(dir, APP_DB_FILE_NAME), { readonly: true, fileMustExist: true, timeout: 0 });
  try {
    return String(db.prepare('SELECT version FROM schema_version').pluck().get());
  } catch (error) {
    return error instanceof Error && 'code' in error ? String(error.code) : 'unknown';
  } finally {
    db.close();
  }
}

describe('openStorage', () => {
  it('leaves the App DB migrated and held, and frees it when the stack is unwound', async () => {
    const dir = join(freshDataDir(), 'new', 'data');
    const steps = context();

    expect(openStorage(dir, steps)).toEqual({ ok: true, value: undefined });
    expect(otherRead(dir)).toBe('SQLITE_BUSY');
    await steps.teardown.unwind();
    expect(otherRead(dir)).toBe('1');
  });

  it('keeps trying while another owner holds the App DB, then says already_running and touches nothing', async () => {
    const dir = freshDataDir();
    const opened = openAppDb({ path: join(dir, APP_DB_FILE_NAME), migrations: FOUNDATION_MIGRATIONS });
    if (!opened.ok) throw new Error(opened.error.code);
    holders.push(opened.value.connection);
    expect(holdAppDb(opened.value.connection).ok).toBe(true);
    const before = readdirSync(dir).sort();
    const steps = context();

    expect(openStorage(dir, steps)).toEqual({
      ok: false,
      error: { kind: 'failed', failure: { code: 'already_running' } },
    });
    await steps.teardown.unwind();
    expect(readdirSync(dir).sort()).toEqual(before);
    expect(opened.value.connection.prepare('SELECT version FROM schema_version').pluck().get()).toBe(1);
  });

  it('does not retry a failure that is not a collision', () => {
    const dir = freshDataDir();
    writeFileSync(join(dir, APP_DB_FILE_NAME), 'this is not a SQLite database'.repeat(200));

    expect(openStorage(dir, context())).toEqual({
      ok: false,
      error: { kind: 'failed', failure: { code: 'app_db_damaged' } },
    });
  });

  it('reports a data folder that is a file as data_dir_unavailable', () => {
    const file = join(freshDataDir(), 'a-file');
    writeFileSync(file, '');

    expect(openStorage(file, context())).toEqual({
      ok: false,
      error: { kind: 'failed', failure: { code: 'data_dir_unavailable' } },
    });
  });

  it('stops before touching the folder when the close was already requested', () => {
    const dir = join(freshDataDir(), 'data');

    expect(openStorage(dir, context(AbortSignal.abort()))).toEqual({ ok: false, error: { kind: 'aborted' } });
    expect(existsSync(dir)).toBe(false);
  });
});
