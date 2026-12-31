// Logger mínimo a stderr (012 FR-005): una línea JSON por aviso con ts, level, process y msg, sin los fields (los copia
// campo por campo el adaptador de 001 T045 y T046).
import { describe, expect, it } from 'vitest';

import type { Logger } from '@application/ports/Logger';
import { StderrLogger } from '@infrastructure/logging/StderrLogger';

import { FakeClock } from '../../../support/clock.ts';

const line = (level: string, msg: string): string =>
  `${JSON.stringify({ ts: '1970-01-02T00:00:00.000Z', level, process: 'engine', msg })}\n`;

describe('StderrLogger', () => {
  it('writes one JSON line per level with the time in UTC', () => {
    const lines: string[] = [];
    const logger = new StderrLogger({
      process: 'engine',
      clock: new FakeClock(86_400_000),
      write: (text) => lines.push(text),
    });
    logger.debug('a');
    logger.info('b');
    logger.warn('c');
    logger.error('d');

    expect(lines).toEqual([line('debug', 'a'), line('info', 'b'), line('warn', 'c'), line('error', 'd')]);
  });

  it('never writes the fields it receives through the port', () => {
    const lines: string[] = [];
    // Por el puerto, como lo usa la app: así recibe fields.
    const logger: Logger = new StderrLogger({
      process: 'core',
      clock: new FakeClock(),
      write: (text) => lines.push(text),
    });
    logger.info('e', { phase: 'secret-phase' });

    expect(lines.join('')).toContain('"process":"core"');
    expect(lines.join('')).not.toContain('secret-phase');
  });
});

describe('StderrLogger with an invalid clock', () => {
  it.each([[Number.NaN], [Number.POSITIVE_INFINITY], [9e15]])('writes the line with ts null for %s', (now) => {
    const lines: string[] = [];
    const logger = new StderrLogger({ process: 'core', clock: { now: () => now }, write: (text) => lines.push(text) });
    logger.error('x');

    expect(lines).toEqual([`${JSON.stringify({ ts: null, level: 'error', process: 'core', msg: 'x' })}\n`]);
  });
});
