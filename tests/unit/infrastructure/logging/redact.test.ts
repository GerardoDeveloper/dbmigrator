// Redacción y copia campo por campo del adaptador de Logger (001 T045, §10.7, 003 FR-011): `password`, `secret`,
// `token`, `connectionString` y `*.password` nunca llegan a la salida; el adaptador copia solo los campos de
// `LogFields`, con el tipo del puerto, y nunca serializa el objeto recibido, aunque los tipos se eludan.
import { describe, expect, it } from 'vitest';

import type { LogFields, Logger } from '@application/ports/Logger';
import type { RunId } from '@domain/value-objects/Identifier';
import { REDACTED, SECRET_TERMS } from '@infrastructure/logging/createProcessLogging';
import { copyLogFields, PinoLogger } from '@infrastructure/logging/PinoLogger';
import { PinoLogWriter, type LineSink } from '@infrastructure/logging/PinoLogWriter';
import { createRedactor } from '@lib/redaction';

import { FakeClock } from '../../../support/clock.ts';
import { SequentialIdGenerator } from '../../../support/ids.ts';

const ids = new SequentialIdGenerator();
const RUN_ID = ids.next('RunId');
const CHUNK_ID = ids.next('ChunkId');
const SECRET = 'hunter2-canary';
const redact = createRedactor({ terms: SECRET_TERMS, censor: REDACTED, maxDepth: 8 });

function logger() {
  const lines: string[] = [];
  const runLines: string[] = [];
  const main: LineSink = { write: (line) => lines.push(line) };
  const run: LineSink = { write: (line) => runLines.push(line) };
  const writer = new PinoLogWriter({ process: 'core', clock: new FakeClock(86_400_000), level: 'debug', main });
  const adapter: Logger = new PinoLogger({ writer, redact, runs: { run: () => run } });
  return { adapter, lines, runLines, parsed: () => lines.map((line): unknown => JSON.parse(line)) };
}

describe('Logger adapter: redaction (T045)', () => {
  it.each(['password', 'secret', 'token', 'connectionString'])('censors %s in the redaction rules', (key) => {
    expect(redact({ [key]: SECRET })).toEqual({ [key]: REDACTED });
  });

  it('censors *.password one level down, and deeper', () => {
    expect(redact({ profile: { password: SECRET }, a: { b: { password: SECRET } } })).toEqual({
      profile: { password: REDACTED },
      a: { b: { password: REDACTED } },
    });
  });

  it('drops a password that arrives next to runId: the key never reaches the output', () => {
    const { adapter, lines } = logger();
    const fields = { runId: RUN_ID, password: SECRET };
    // Una variable anotada como `LogFields` que trae una clave de más por otra vía (el tipo no la ve).
    const loose: LogFields = fields;
    adapter.info('chunk committed', loose);
    // Un spread tampoco lo ve el chequeo de claves de más al anotar la variable.
    const extra = { connectionString: SECRET };
    const spread: LogFields = { runId: RUN_ID, ...extra };
    adapter.info('chunk committed', spread);

    expect(lines.join('')).not.toContain(SECRET);
    expect(lines.join('')).not.toContain('password');
    expect(lines.join('')).not.toContain('connectionString');
    expect(lines.join('')).toContain(RUN_ID);
  });

  it('never serializes the received object: no toJSON, getter or nested value of a field runs', () => {
    const { adapter, lines } = logger();
    const hostile = {
      runId: RUN_ID,
      toJSON: () => ({ password: SECRET }),
      get table(): string {
        throw new Error(SECRET);
      },
      phase: { password: SECRET },
    };
    expect(() => {
      adapter.warn('hostile fields', hostile as unknown as LogFields);
    }).not.toThrow();
    expect(lines.join('')).not.toContain(SECRET);
    expect(lines).toHaveLength(1);
  });

  it('survives a Proxy that throws on every read, and fields that are not an object', () => {
    const { adapter, lines } = logger();
    const proxy = new Proxy(
      {},
      {
        get: () => {
          throw new Error(SECRET);
        },
      },
    );
    adapter.error('proxy', proxy as LogFields);
    adapter.error('not an object', 'password=hunter2' as unknown as LogFields);
    expect(lines).toHaveLength(2);
    expect(lines.join('')).not.toContain('hunter2');
  });

  it('copies each §13 field with its port type and drops wrong types', () => {
    expect(
      copyLogFields({
        runId: RUN_ID,
        phase: 'load',
        table: 'public.users',
        chunkId: 'c',
        correlationId: 'r',
        durationMs: 12.5,
        rows: 9_007_199_254_740_993n,
      }),
    ).toEqual({
      runId: RUN_ID,
      phase: 'load',
      table: 'public.users',
      chunkId: 'c',
      correlationId: 'r',
      durationMs: 12.5,
      rows: '9007199254740993',
    });
    expect(copyLogFields({ phase: 1, rows: 5, durationMs: Number.POSITIVE_INFINITY, table: null })).toEqual({});
    expect(copyLogFields(null)).toEqual({});
  });

  it('cuts a text field at 512 characters', () => {
    const copied = copyLogFields({ table: 'x'.repeat(10_000) });
    expect(copied['table']).toHaveLength(512);
  });

  it('writes a non-string message as empty, without converting it', () => {
    const { adapter, parsed } = logger();
    const message = {
      toString: () => SECRET,
    };
    adapter.info(message as unknown as string);
    expect(parsed()).toEqual([expect.objectContaining({ msg: '' })]);
  });
});

describe('Logger adapter: line format and Run routing', () => {
  it('writes the §13 fields with ts in UTC, level label and process, without pid or hostname', () => {
    const { adapter, parsed } = logger();
    adapter.debug('batch read', {
      runId: RUN_ID,
      phase: 'read',
      table: 't',
      chunkId: CHUNK_ID,
      durationMs: 3,
      rows: 2n,
    });

    expect(parsed()).toEqual([
      {
        level: 'debug',
        ts: '1970-01-02T00:00:00.000Z',
        process: 'core',
        runId: RUN_ID,
        phase: 'read',
        table: 't',
        chunkId: CHUNK_ID,
        durationMs: 3,
        rows: '2',
        msg: 'batch read',
      },
    ]);
  });

  it('also sends a line with a valid runId to the Run file, and only that line', () => {
    const { adapter, lines, runLines } = logger();
    adapter.info('with run', { runId: RUN_ID });
    adapter.info('without run');
    adapter.info('bad run id', { runId: '../../etc/passwd' as RunId });

    expect(lines).toHaveLength(3);
    expect(runLines).toEqual([lines[0]]);
  });

  it('writes a record to the main sink and to the extra sink of that record only', () => {
    const main: string[] = [];
    const extra: string[] = [];
    const writer = new PinoLogWriter({
      process: 'renderer',
      clock: new FakeClock(0),
      level: 'info',
      main: { write: (line) => main.push(line) },
    });
    writer.write({ level: 'error', msg: 'one', fields: { count: 1 }, also: { write: (line) => extra.push(line) } });
    writer.write({ level: 'info', msg: 'two', fields: {}, also: undefined });

    expect(main.map((line): unknown => JSON.parse(line))).toEqual([
      { level: 'error', ts: '1970-01-01T00:00:00.000Z', process: 'renderer', count: 1, msg: 'one' },
      { level: 'info', ts: '1970-01-01T00:00:00.000Z', process: 'renderer', msg: 'two' },
    ]);
    expect(extra).toEqual([main[0]]);
  });

  it('writes ts null when the clock is invalid', () => {
    const lines: string[] = [];
    const writer = new PinoLogWriter({
      process: 'engine',
      clock: { now: () => Number.NaN },
      level: 'info',
      main: { write: (line) => lines.push(line) },
    });
    new PinoLogger({ writer, redact, runs: { run: () => ({ write: () => undefined }) } }).warn('w');
    expect(JSON.parse(lines[0] ?? '')).toEqual(expect.objectContaining({ ts: null, level: 'warn', msg: 'w' }));
  });

  it('honors the minimum level', () => {
    const lines: string[] = [];
    const writer = new PinoLogWriter({
      process: 'core',
      clock: new FakeClock(0),
      level: 'info',
      main: { write: (line) => lines.push(line) },
    });
    const adapter = new PinoLogger({ writer, redact, runs: { run: () => ({ write: () => undefined }) } });
    adapter.debug('hidden');
    adapter.info('shown');
    expect(lines).toHaveLength(1);
  });

  it('never throws when the destination throws', () => {
    const writer = new PinoLogWriter({
      process: 'core',
      clock: new FakeClock(0),
      level: 'info',
      main: {
        write: () => {
          throw new Error('disk');
        },
      },
    });
    const adapter = new PinoLogger({ writer, redact, runs: { run: () => ({ write: () => undefined }) } });
    expect(() => {
      adapter.error('boom');
    }).not.toThrow();
  });
});
