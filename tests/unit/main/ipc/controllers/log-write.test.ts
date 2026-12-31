// Handler de log:write (001 T046, §13): pasa el aviso validado al log del renderer, con un límite de tasa por ventana
// fija; al pasarlo descarta y avisa una sola vez por ventana; la ventana se reinicia cuando el reloj se aleja una ventana
// de su comienzo, hacia adelante o hacia atrás, y no si oscila menos que eso.
// Por el router, el contrato rechaza texto libre o claves de más antes de llegar al handler.
import { describe, expect, it } from 'vitest';

import { createLogWriteHandler, RENDERER_LOG_RATE, type RendererLogSink } from '@main/ipc/controllers/log-write';
import { createIpcRouter } from '@main/ipc/router';
import type { IpcRequest } from '@shared/contracts/ipc';

import { FakeClock } from '../../../../support/clock.ts';
import { RecordingLogger } from '../../../../support/logger.ts';

const ENTRY: IpcRequest<'log:write'> = { event: 'unhandled-error', errorKind: 'TypeError', errorCode: null, count: 1 };
const SIGNAL = new AbortController().signal;

function handler(clock: { now(): number } = new FakeClock(1_000), rate = { maxEntries: 2, windowMs: 100 }) {
  const written: IpcRequest<'log:write'>[] = [];
  const sink: RendererLogSink = { write: (entry) => written.push(entry) };
  const logger = new RecordingLogger();
  return { written, logger, handle: createLogWriteHandler({ sink, clock, logger, rate }) };
}

describe('createLogWriteHandler', () => {
  it('writes up to the limit, then drops and warns once per window, always answering {}', async () => {
    const { written, logger, handle } = handler();
    const results = [];
    for (let index = 0; index < 5; index += 1) results.push(await handle(ENTRY, SIGNAL));

    expect(written).toHaveLength(2);
    expect(results.every((result) => result.ok && Object.keys(result.value).length === 0)).toBe(true);
    expect(logger.entries).toEqual([{ level: 'warn', msg: 'renderer log rate limited', fields: undefined }]);
  });

  it('opens a new window when the previous one ends', async () => {
    const clock = new FakeClock(1_000);
    const { written, logger, handle } = handler(clock);
    for (let index = 0; index < 3; index += 1) await handle(ENTRY, SIGNAL);
    clock.advance(99);
    await handle(ENTRY, SIGNAL);
    clock.advance(1);
    await handle(ENTRY, SIGNAL);
    for (let index = 0; index < 2; index += 1) await handle(ENTRY, SIGNAL);

    expect(written).toHaveLength(4);
    expect(logger.entries).toHaveLength(2);
  });

  it('opens a new window when the clock goes back', async () => {
    let now = 5_000;
    const { written, handle } = handler({ now: () => now });
    for (let index = 0; index < 3; index += 1) await handle(ENTRY, SIGNAL);
    now = 10;
    await handle(ENTRY, SIGNAL);

    expect(written).toHaveLength(3);
  });

  it('does not reopen the window when the clock oscillates by less than the window', async () => {
    let now = 5_000;
    const { written, logger, handle } = handler({ now: () => now });
    for (let index = 0; index < 10; index += 1) {
      now = index % 2 === 0 ? 5_000 : 4_999;
      await handle(ENTRY, SIGNAL);
    }

    expect(written).toHaveLength(2);
    expect(logger.entries).toHaveLength(1);
  });

  it('never reopens the window with an invalid clock: drops past the limit', async () => {
    const { written, handle } = handler({ now: () => Number.NaN });
    for (let index = 0; index < 10; index += 1) await handle(ENTRY, SIGNAL);

    expect(written).toHaveLength(2);
  });

  it('declares a default of 20 entries every 10 s', () => {
    expect(RENDERER_LOG_RATE).toEqual({ maxEntries: 20, windowMs: 10_000 });
  });
});

describe('log:write through the router', () => {
  function router() {
    const { written, handle } = handler();
    const logger = new RecordingLogger();
    const ipc = createIpcRouter(
      { 'app:getInfo': () => Promise.reject(new Error('unused')), 'log:write': handle },
      logger,
    );
    return { written, ipc };
  }

  it('accepts a valid entry and answers ok with an empty object', async () => {
    const { written, ipc } = router();
    await expect(ipc.dispatch('log:write', ENTRY, SIGNAL)).resolves.toEqual({ ok: true, data: {} });
    expect(written).toEqual([ENTRY]);
  });

  it.each([
    ['a message', { ...ENTRY, message: 'password=hunter2' }],
    ['an unknown event', { ...ENTRY, event: 'free text' }],
    ['a kind with spaces', { ...ENTRY, errorKind: 'Type Error hunter2' }],
    ['a kind too long', { ...ENTRY, errorKind: 'E'.repeat(33) }],
    ['a code out of range', { ...ENTRY, errorCode: 10_000 }],
    ['a fractional code', { ...ENTRY, errorCode: 1.5 }],
    ['a zero count', { ...ENTRY, count: 0 }],
    ['a count beyond int32', { ...ENTRY, count: 2_147_483_648 }],
    ['a missing field', { event: 'unhandled-error', errorKind: 'TypeError', count: 1 }],
  ])('rejects %s without reaching the handler or echoing it', async (_case, request) => {
    const { written, ipc } = router();
    const result = await ipc.dispatch('log:write', request, SIGNAL);

    expect(result).toMatchObject({ ok: false, error: { code: 'IPC_INVALID_REQUEST' } });
    expect(JSON.stringify(result)).not.toContain('hunter2');
    expect(written).toEqual([]);
  });
});
