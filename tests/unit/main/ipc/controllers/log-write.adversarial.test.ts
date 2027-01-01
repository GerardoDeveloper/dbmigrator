// Pruebas adversariales de `log:write` (001 T046, §13; test-breaker): borde exacto de la ventana del límite de tasa,
// varias ventanas seguidas, reloj que salta a +Infinity, y el contrato con claves de más, números raros y texto libre
// escondido en `errorKind`. Reloj falso; el router valida con el contrato antes del handler.
import { describe, expect, it } from 'vitest';

import { createLogWriteHandler } from '@main/ipc/controllers/log-write';
import { IPC_CONTRACT, type IpcRequest } from '@shared/contracts/ipc';

import { FakeClock } from '../../../../support/clock.ts';
import { RecordingLogger } from '../../../../support/logger.ts';

const ENTRY: IpcRequest<'log:write'> = { event: 'unhandled-error', errorKind: 'TypeError', errorCode: null, count: 1 };
const SIGNAL = new AbortController().signal;
const schema = IPC_CONTRACT['log:write'].request;

function handler(clock: { now(): number }, rate = { maxEntries: 3, windowMs: 1_000 }) {
  const written: IpcRequest<'log:write'>[] = [];
  const logger = new RecordingLogger();
  const handle = createLogWriteHandler({ sink: { write: (entry) => written.push(entry) }, clock, logger, rate });
  return { written, logger, handle };
}

describe('log:write adversarial: rate limit', () => {
  it('lets exactly maxEntries through per window, over many consecutive windows', async () => {
    const clock = new FakeClock(5_000);
    const { written, logger, handle } = handler(clock);
    for (let window = 0; window < 10; window += 1) {
      for (let index = 0; index < 7; index += 1) await handle(ENTRY, SIGNAL);
      clock.advance(1_000);
    }

    expect(written).toHaveLength(30);
    expect(logger.entries).toHaveLength(10);
  });

  it('keeps the window closed at windowMs - 1 and opens it at windowMs', async () => {
    const clock = new FakeClock(5_000);
    const { written, handle } = handler(clock);
    for (let index = 0; index < 4; index += 1) await handle(ENTRY, SIGNAL);
    clock.advance(999);
    await handle(ENTRY, SIGNAL);
    expect(written).toHaveLength(3);
    clock.advance(1);
    await handle(ENTRY, SIGNAL);
    expect(written).toHaveLength(4);
  });

  it('does not let an entry through per call when the clock jumps to +Infinity and stays there', async () => {
    const { written, handle } = handler({ now: () => Number.POSITIVE_INFINITY });
    for (let index = 0; index < 10; index += 1) await handle(ENTRY, SIGNAL);

    expect(written.length).toBeLessThanOrEqual(3);
  });
});

describe('log:write adversarial: contract', () => {
  it.each([
    ['a stack', { ...ENTRY, stack: 'at x' }],
    ['a trailing newline in errorKind', { ...ENTRY, errorKind: 'TypeError\n' }],
    ['ANSI in errorKind', { ...ENTRY, errorKind: 'A\u001b[2J' }],
    ['a non-ASCII letter in errorKind', { ...ENTRY, errorKind: 'Typ\u0435Error' }],
    ['errorKind longer than 32', { ...ENTRY, errorKind: `E${'x'.repeat(32)}` }],
    ['errorCode as text', { ...ENTRY, errorCode: '100' }],
    ['NaN count', { ...ENTRY, count: Number.NaN }],
    ['Infinity count', { ...ENTRY, count: Number.POSITIVE_INFINITY }],
    ['an unknown event', { ...ENTRY, event: 'other' }],
    [
      'a __proto__ key',
      JSON.parse('{"event":"unhandled-error","errorKind":"E","errorCode":null,"count":1,"__proto__":{"x":1}}'),
    ],
  ])('rejects %s', (_name, value) => {
    expect(schema.safeParse(value).success).toBe(false);
  });

  it.each([
    ['the max errorKind', { ...ENTRY, errorKind: `E${'x'.repeat(31)}` }],
    ['-0 as errorCode', { ...ENTRY, errorCode: -0 }],
    ['the min errorCode', { ...ENTRY, errorCode: -9_999 }],
    ['the max count', { ...ENTRY, count: 2_147_483_647 }],
  ])('accepts %s', (_name, value) => {
    expect(schema.safeParse(value).success).toBe(true);
  });
});
