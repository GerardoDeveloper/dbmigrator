// Pruebas adversariales del adaptador de Logger (001 T045 y T046, §13, FR-018, 012 FR-005; test-breaker): una línea por
// registro aunque los campos traigan saltos de línea, ANSI, controles C1 o marcas bidi (un nombre de tabla viene de la
// base de origen); `runId` en mayúsculas o con `../` no elige archivo; los secretos dentro de Buffer, Map, Set o
// `Error.cause` no salen; nada va a stdout ni con el disco roto. Reloj falso; disco en memoria.
import * as fc from 'fast-check';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { LogFields } from '@application/ports/Logger';
import type { RunId } from '@domain/value-objects/Identifier';
import { createProcessLogging, REDACTED, SECRET_TERMS } from '@infrastructure/logging/createProcessLogging';
import { PinoLogger } from '@infrastructure/logging/PinoLogger';
import { PinoLogWriter, type LineSink } from '@infrastructure/logging/PinoLogWriter';
import { createRedactor } from '@lib/redaction';

import { FakeClock } from '../../../support/clock.ts';
import { RecordingLogger } from '../../../support/logger.ts';
import { PROPERTY_PARAMS } from '../../../support/property.ts';

import { MemoryLogFs } from './memory-log-fs.ts';

const SECRET = 'hunter2-canary';
const redact = createRedactor({ terms: SECRET_TERMS, censor: REDACTED, maxDepth: 8 });

function adapter() {
  const lines: string[] = [];
  const routed: string[] = [];
  const main: LineSink = { write: (line) => lines.push(line) };
  const writer = new PinoLogWriter({ process: 'core', clock: new FakeClock(86_400_000), level: 'debug', main });
  const logger = new PinoLogger({
    writer,
    redact,
    runs: {
      run: (id) => {
        routed.push(id);
        return { write: () => undefined };
      },
    },
  });
  return { logger, lines, routed };
}

// Controles C0, DEL, C1 y marcas bidi que una terminal o un visor interpretan en lugar de mostrar.
function rawControls(text: string): number[] {
  const found: number[] = [];
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    const bidi = (code >= 0x202a && code <= 0x202e) || (code >= 0x2066 && code <= 0x2069);
    if (code < 0x20 || (code >= 0x7f && code <= 0x9f) || bidi) found.push(code);
  }
  return found;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Logger adapter adversarial: line injection', () => {
  it('writes exactly one JSON line per record, whatever the text fields carry (property)', async () => {
    await fc.assert(
      fc.property(
        fc.string({ unit: 'binary', maxLength: 600 }),
        fc.string({ unit: 'binary', maxLength: 50 }),
        (text, msg) => {
          const { logger, lines } = adapter();
          logger.info(msg, { phase: text, table: text, correlationId: text });
          if (lines.length !== 1) return false;
          const [line] = lines;
          if (line === undefined || !line.endsWith('\n') || line.slice(0, -1).includes('\n')) return false;
          const parsed: unknown = JSON.parse(line);
          return typeof parsed === 'object' && parsed !== null;
        },
      ),
      PROPERTY_PARAMS,
    );
  });

  it.each([
    ['CR and LF', 'a\r\nb'],
    ['ANSI ESC (7-bit CSI)', '\u001b[2Jcleared'],
    ['C1 CSI (8-bit, U+009B)', '\u009b2Jcleared'],
    ['bidi override (U+202E)', 'abc\u202edcba'],
    ['NUL', 'a\u0000b'],
  ])('escapes %s from a table name, so a terminal that shows the file runs no control', (_name, table) => {
    const { logger, lines } = adapter();
    logger.info('table copied', { table });
    const [line] = lines;
    // La línea guarda el valor (se puede leer con JSON.parse), pero sin controles C0/C1 ni bidi crudos.
    expect(line).toBeDefined();
    expect(JSON.parse(line ?? '')).toMatchObject({ table });
    expect(rawControls(line?.slice(0, -1) ?? '')).toEqual([]);
  });
});

describe('Logger adapter adversarial: runId routing', () => {
  it.each([
    ['upper-case UUID v7', '0190A000-0000-7000-8000-000000000001'],
    ['path traversal', '../../etc/passwd'],
    ['traversal after a valid prefix', '0190a000-0000-7000-8000-000000000001/../../x'],
    ['NUL', '0190a000-0000-7000-8000-00000000000\u0000'],
    ['UUID v4', '0190a000-0000-4000-8000-000000000001'],
  ])('does not route a %s to a Run file, and still writes the line', (_name, runId) => {
    const { logger, lines, routed } = adapter();
    logger.info('x', { runId } as unknown as LogFields);

    expect(routed).toEqual([]);
    expect(lines).toHaveLength(1);
  });
});

describe('Logger adapter adversarial: secrets inside containers', () => {
  it('never writes a secret carried by a Buffer, Map, Set, Error.cause or toJSON in a field', () => {
    const { logger, lines } = adapter();
    const error = new Error(`password=${SECRET}`, { cause: new Error(SECRET) });
    const fields = {
      phase: Buffer.from(SECRET),
      table: new Map([['password', SECRET]]),
      chunkId: new Set([SECRET]),
      correlationId: error,
      runId: { toJSON: () => SECRET },
      rows: { valueOf: () => SECRET },
    };
    logger.error('x', fields as unknown as LogFields);

    expect(lines.join('')).not.toContain(SECRET);
    expect(lines.join('')).not.toContain(Buffer.from(SECRET).toString('hex'));
  });
});

describe('Logger adapter adversarial: stdout and broken disk', () => {
  it('never writes to stdout or throws, with the folder broken and full disk, at every level', async () => {
    const stdout = vi.spyOn(process.stdout, 'write');
    const fs = new MemoryLogFs();
    fs.mkdirFails = true;
    const mirror = new RecordingLogger();
    const logging = createProcessLogging(
      { fs, clock: new FakeClock(86_400_000), dir: '/logs', level: 'debug', mirror },
      'engine',
    );
    for (const level of ['debug', 'info', 'warn', 'error'] as const) {
      logging.logger[level]('x', { runId: '0190a000-0000-7000-8000-000000000001' as RunId });
    }
    fs.mkdirFails = false;
    fs.writeFaults.push('enospc', 'partial', 'enospc');
    for (let index = 0; index < 5; index += 1) logging.logger.info('y');
    await logging.close();

    expect(stdout).not.toHaveBeenCalled();
    expect(mirror.entries.map((entry) => entry.level)).not.toContain('info');
  });
});
