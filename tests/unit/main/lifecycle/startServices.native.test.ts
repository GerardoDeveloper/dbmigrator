// Pasos del arranque de core (001 T043, §26.1): startServices deja el router listo y apila un deshacer por paso; al
// deshacer, la App DB queda cerrada y libre. Con la señal ya cancelada no toca la carpeta, y si un paso falla deshacer
// lo suyo no suelta la App DB que tiene otro dueño.
import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import Sqlite from 'better-sqlite3';

import { holdAppDb } from '@infrastructure/app-db/heldAppDb';
import { parseCoreArgs } from '@main/core-args';
import { buildAppInfo } from '@main/ipc/controllers/app-info';
import { APP_DB_FILE_NAME, startServices, type StartupInput } from '@main/lifecycle/startup';
import { UndoStack } from '@main/lifecycle/undo-stack';

import { FakeClock } from '../../../support/clock.ts';
import { RecordingLogger } from '../../../support/logger.ts';
import { coreArgs, ENGINE_ENTRY, freshDataDir } from '../../../support/sidecar-process.ts';

function input(dir: string): StartupInput {
  const args = parseCoreArgs(coreArgs(ENGINE_ENTRY, dir));
  if (!args.ok) throw new Error('coreArgs should be valid');
  const info = buildAppInfo(args.value, { platform: 'linux', release: '6', arch: 'x64', tempDir: '/tmp' });
  if (!info.ok) throw new Error('linux is supported');
  return { args: args.value, info: info.value, clock: new FakeClock(0), stderrLogger: new RecordingLogger() };
}

// Dice si la App DB quedó libre: otra conexión puede tomarla en exclusiva.
function isFree(dir: string): boolean {
  const db = new Sqlite(join(dir, APP_DB_FILE_NAME), { fileMustExist: true, timeout: 0 });
  try {
    return holdAppDb(db).ok;
  } finally {
    db.close();
  }
}

describe('startServices', () => {
  it('leaves a router that answers and holds the App DB until the stack is unwound', async () => {
    const dir = freshDataDir();
    const teardown = new UndoStack(() => undefined);

    const started = startServices(input(dir), teardown, new AbortController().signal);

    expect(started.ok).toBe(true);
    if (!started.ok) return;
    const info = await started.value.router.dispatch('app:getInfo', {}, new AbortController().signal);
    expect(info).toMatchObject({ ok: true, data: { version: '0.0.0-test' } });
    expect(existsSync(join(dir, APP_DB_FILE_NAME))).toBe(true);
    expect(isFree(dir)).toBe(false);
    await teardown.unwind();
    expect(isFree(dir)).toBe(true);
  });

  it('does not touch the folder when the close was already requested', async () => {
    const dir = join(freshDataDir(), 'data');
    const teardown = new UndoStack(() => undefined);

    expect(startServices(input(dir), teardown, AbortSignal.abort())).toEqual({ ok: false, error: { kind: 'aborted' } });
    await teardown.unwind();
    expect(existsSync(dir)).toBe(false);
  });

  it('fails with already_running on a held App DB, and unwinding its own stack leaves the holder alone', async () => {
    const dir = freshDataDir();
    const other = new UndoStack(() => undefined);
    const first = startServices(input(dir), other, new AbortController().signal);
    expect(first.ok).toBe(true);
    const teardown = new UndoStack(() => undefined);

    expect(startServices(input(dir), teardown, new AbortController().signal)).toEqual({
      ok: false,
      error: { kind: 'failed', failure: { code: 'already_running' } },
    });
    await teardown.unwind();
    expect(isFree(dir)).toBe(false);
    await other.unwind();
    expect(isFree(dir)).toBe(true);
  });
});
