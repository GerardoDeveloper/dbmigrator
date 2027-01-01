// Logs de un sidecar armados (001 T046, §13): archivo por proceso y por Run en disco real, permisos solo del dueño,
// espejo de `warn` y `error` en stderr, problemas de los archivos avisados con un texto fijo, caché de archivos de Run
// con tope y cierre ordenado. Reloj falso; carpeta temporal propia de cada prueba.
import { mkdir, mkdtemp, readdir, readFile, rm, stat, chmod } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import type { LogFields, Logger } from '@application/ports/Logger';
import {
  createProcessLogging,
  createRendererLogging,
  LOG_FILE_LIMITS,
  type LoggingParts,
} from '@infrastructure/logging/createProcessLogging';
import { LogFiles, MAX_OPEN_RUN_FILES } from '@infrastructure/logging/LogFiles';
import { nodeLogFileSystem } from '@infrastructure/logging/LogFileSystem';
import { TeeLogger } from '@infrastructure/logging/TeeLogger';

import { FakeClock } from '../../../support/clock.ts';
import { SequentialIdGenerator } from '../../../support/ids.ts';
import { RecordingLogger } from '../../../support/logger.ts';

import { MemoryLogFs } from './memory-log-fs.ts';

const DAY = '1970-01-02';
// En Windows los permisos son ACL y Node informa 0o666 y 0o777: ahí no se miden con el modo (pendiente de 001 T046 en
// Windows).
const OWNER_FILE_MODE = process.platform === 'win32' ? 0o666 : 0o600;
const OWNER_DIR_MODE = process.platform === 'win32' ? 0o777 : 0o700;
const dirs: string[] = [];
// Identificadores UUID v7 válidos: `LogFiles` no abre archivo para otro formato.
const runIdAt = (index: number): string => `0190a000-0000-7000-8000-${String(index).padStart(12, '0')}`;

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'dbm-logs-'));
  dirs.push(dir);
  return dir;
}

afterEach(async () => {
  for (const dir of dirs.splice(0)) {
    await chmod(dir, 0o700).catch(() => undefined);
    await rm(dir, { recursive: true, force: true });
  }
});

function parts(dir: string, mirror: Logger = new RecordingLogger()): LoggingParts {
  return { fs: nodeLogFileSystem, clock: new FakeClock(86_400_000), dir, level: 'info', mirror };
}

describe('createProcessLogging on disk', () => {
  it('rotates at 10 MB (§13) and lets at most 1 MiB wait in memory per file', () => {
    expect(LOG_FILE_LIMITS).toEqual({ maxFileBytes: 10 * 1024 * 1024, maxPendingBytes: 1024 * 1024 });
  });

  it('writes the process file and the Run file, readable only by the owner', async () => {
    const dir = await tempDir();
    const runId = new SequentialIdGenerator().next('RunId');
    const logging = createProcessLogging(parts(join(dir, 'logs')), 'engine');
    logging.logger.info('chunk committed', { runId, rows: 10n });
    logging.logger.info('engine ready');
    await logging.close();

    const own = await readFile(join(dir, 'logs', `engine-${DAY}.log`), 'utf8');
    const run = await readFile(join(dir, 'logs', 'runs', `${runId}.log`), 'utf8');
    expect(own.trim().split('\n')).toHaveLength(2);
    expect(run.trim().split('\n')).toHaveLength(1);
    expect(JSON.parse(run)).toEqual(expect.objectContaining({ process: 'engine', runId, rows: '10' }));
    expect((await stat(join(dir, 'logs', `engine-${DAY}.log`))).mode & 0o777).toBe(OWNER_FILE_MODE);
    expect((await stat(join(dir, 'logs', 'runs'))).mode & 0o777).toBe(OWNER_DIR_MODE);
  });

  it('closes to the owner a log folder that already existed with permissions for others', async () => {
    const dir = await tempDir();
    const logs = join(dir, 'logs');
    await mkdir(join(logs, 'runs'), { recursive: true });
    await chmod(logs, 0o755);
    await chmod(join(logs, 'runs'), 0o777);
    const logging = createProcessLogging(parts(logs), 'core');
    logging.logger.info('first', { runId: new SequentialIdGenerator().next('RunId') });
    await logging.close();

    expect((await stat(logs)).mode & 0o777).toBe(OWNER_DIR_MODE);
    expect((await stat(join(logs, 'runs'))).mode & 0o777).toBe(OWNER_DIR_MODE);
  });

  it('mirrors only warn and error to stderr, and warns there with a fixed text when the folder is not writable', async () => {
    const dir = await tempDir();
    await chmod(dir, 0o500);
    const mirror = new RecordingLogger();
    const logging = createProcessLogging(parts(join(dir, 'logs'), mirror), 'core');
    logging.logger.info('quiet');
    logging.logger.error('loud');
    await logging.close();

    expect(mirror.entries.map((entry) => entry.msg)).toEqual(['loud', 'log file write failed']);
    expect(JSON.stringify(mirror.entries)).not.toContain(dir);
  });

  it('writes the renderer file with the fixed message of the event', async () => {
    const dir = await tempDir();
    const renderer = createRendererLogging(parts(dir));
    renderer.log.write({ event: 'unhandled-error', errorKind: 'TypeError', errorCode: 100, count: 4 });
    await renderer.close();

    const line: unknown = JSON.parse(await readFile(join(dir, `renderer-${DAY}.log`), 'utf8'));
    expect(line).toEqual({
      level: 'error',
      ts: '1970-01-02T00:00:00.000Z',
      process: 'renderer',
      errorKind: 'TypeError',
      errorCode: 100,
      count: 4,
      msg: 'renderer unhandled error',
    });
  });

  it('closes a finished Run file and reopens it at the end if another line comes', async () => {
    const dir = await tempDir();
    const runId = new SequentialIdGenerator().next('RunId');
    const logging = createProcessLogging(parts(dir), 'core');
    logging.logger.info('first', { runId });
    await logging.closeRun(runId);
    logging.logger.info('late', { runId });
    await logging.closeRun('not-open');
    await logging.close();

    const run = await readFile(join(dir, 'runs', `${runId}.log`), 'utf8');
    expect(
      run
        .trim()
        .split('\n')
        .map((line) => (JSON.parse(line) as { msg: string }).msg),
    ).toEqual(['first', 'late']);
    expect((await readdir(dir)).sort()).toEqual([`core-${DAY}.log`, 'runs']);
  });
});

describe('LogFiles', () => {
  it('keeps at most MAX_OPEN_RUN_FILES Run files open, closing the least recently used', async () => {
    const fs = new MemoryLogFs();
    const files = new LogFiles({
      fs,
      clock: new FakeClock(0),
      dir: '/l',
      name: 'core',
      limits: { maxFileBytes: 100, maxPendingBytes: 100 },
      onTrouble: () => undefined,
    });
    const first = files.run(runIdAt(0));
    first.write('a\n');
    for (let index = 1; index < MAX_OPEN_RUN_FILES; index += 1) files.run(runIdAt(index)).write('b\n');
    // El Run 0 se vuelve a usar antes de llenar la caché: el que sale al sumar uno más es el 1, no el 0.
    expect(files.run(runIdAt(0))).toBe(first);
    files.run(runIdAt(MAX_OPEN_RUN_FILES)).write('b\n');
    await first.flush();
    await files.close();

    expect(fs.text(`/l/runs/${runIdAt(0)}.log`)).toBe('a\n');
    expect(files.run(runIdAt(0))).not.toBe(first);
    expect(fs.closes).toBe(MAX_OPEN_RUN_FILES + 1);
  });
});

describe('LogFiles.closeRun', () => {
  it('writes what was pending and closes the Run file; closing an unknown Run does nothing', async () => {
    const fs = new MemoryLogFs();
    const files = new LogFiles({
      fs,
      clock: new FakeClock(0),
      dir: '/l',
      name: 'engine',
      limits: { maxFileBytes: 100, maxPendingBytes: 100 },
      onTrouble: () => undefined,
    });
    files.run(runIdAt(0)).write('a\n');
    await files.closeRun(runIdAt(0));
    await files.closeRun('unknown');

    expect(fs.text(`/l/runs/${runIdAt(0)}.log`)).toBe('a\n');
    expect(fs.closes).toBe(1);
  });
});

describe('TeeLogger', () => {
  it('passes every level to every logger, and a throwing logger does not stop the next', () => {
    const broken: Logger = {
      debug: () => {
        throw new Error('x');
      },
      info: () => {
        throw new Error('x');
      },
      warn: () => {
        throw new Error('x');
      },
      error: () => {
        throw new Error('x');
      },
    };
    const recorder = new RecordingLogger();
    const tee = new TeeLogger([broken, recorder]);
    const fields: LogFields = { phase: 'p' };
    tee.debug('d', fields);
    tee.info('i');
    tee.warn('w');
    tee.error('e');

    expect(recorder.entries).toEqual([
      { level: 'debug', msg: 'd', fields },
      { level: 'info', msg: 'i', fields: undefined },
      { level: 'warn', msg: 'w', fields: undefined },
      { level: 'error', msg: 'e', fields: undefined },
    ]);
  });
});
