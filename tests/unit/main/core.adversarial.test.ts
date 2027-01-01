// Pruebas adversariales del ciclo de vida de core y engine con el canal enmarcado real sobre tuberías en memoria
// (012 T002 y T003, FR-005, FR-008; test-breaker). Atacan el cierre: un pedido que no contesta, un Request después de
// Shutdown, dos Shutdown seguidos y una tubería de entrada que se rompe. Sin reloj: se dejan correr vueltas del bucle.
import { PassThrough } from 'node:stream';

import { describe, expect, it } from 'vitest';

import { runEngine } from '@engine-host/engine';
import {
  FRAME_MAGIC,
  MAX_FRAME_PAYLOAD_BYTES,
  decodeEngineCommand,
  type EngineCommand,
  type EngineEvent,
} from '@engine-host/protocol';
import { FramedJsonChannel } from '@infrastructure/system/FramedJsonChannel';
import { FrameFormat } from '@lib/framing';
import { runCore, type CoreParts } from '@main/core';
import type { IpcRouter } from '@main/ipc/router';
import { decodeShellCommand, type CoreResponse, type ShellCommand } from '@main/shell-protocol';

import { RecordingLogger } from '../../support/logger.ts';
import { FakeChannel, ManualTimer } from '../../support/message-channel.ts';

const format = new FrameFormat(FRAME_MAGIC, MAX_FRAME_PAYLOAD_BYTES);
const idle = (): AbortSignal => new AbortController().signal;

function frame(message: unknown): Uint8Array {
  const payload = new TextEncoder().encode(JSON.stringify(message));
  const header = format.header(payload.length);
  if (!header.ok) throw new Error('mensaje de prueba demasiado grande');
  const out = new Uint8Array(header.value.length + payload.length);
  out.set(header.value, 0);
  out.set(payload, header.value.length);
  return out;
}

const id = (n: number): string => `0190a3b4-0000-7000-8000-${String(n).padStart(12, '0')}`;
const request = (n: number): ShellCommand => ({
  protocolVersion: 1,
  messageId: id(n),
  type: 'Request',
  payload: { channel: 'app:getInfo', request: {} },
});
const shutdown = (n: number): ShellCommand => ({ protocolVersion: 1, messageId: id(n), type: 'Shutdown', payload: {} });

async function turns(count: number): Promise<void> {
  for (let index = 0; index < count; index += 1) await new Promise<void>((resolve) => setImmediate(resolve));
}

function coreWith(router: IpcRouter) {
  const input = new PassThrough();
  const output = new PassThrough();
  const replies: Buffer[] = [];
  output.on('data', (chunk: Buffer) => replies.push(chunk));
  const engine = new FakeChannel<EngineEvent, EngineCommand>();
  const calls: string[] = [];
  let n = 100;
  const parts: CoreParts = {
    shell: new FramedJsonChannel<ShellCommand, CoreResponse>({ input, output, format, decode: decodeShellCommand }),
    router,
    logger: new RecordingLogger(),
    nextMessageId: () => id((n += 1)),
    startEngine: () => ({
      channel: engine,
      exited: Promise.resolve({ kind: 'exited', code: 0, signal: null }),
      closeInput: () => {
        calls.push('closeInput');
        engine.end();
      },
      kill: () => {
        calls.push('kill');
      },
    }),
  };
  return { parts, input, replies, engine, calls };
}

// Handler cooperativo: contesta recién cuando se cancela la señal que core le pasa (como haría una E/S con AbortSignal).
const cooperative: IpcRouter = {
  dispatch: (_channel, _payload, signal) =>
    new Promise((resolve) => {
      signal.addEventListener('abort', () => {
        resolve({ ok: false, error: { code: 'IPC_INTERNAL', message: 'cancelled' } });
      });
    }),
};

const instantRouter: IpcRouter = {
  dispatch: () => Promise.resolve({ ok: true, data: { fine: true } }),
};

describe('runCore adversarial: orderly shutdown', () => {
  it('exits and closes engine when stdin closes while a request handler never answers', async () => {
    // Un handler en curso (futuro canal con E/S) no puede impedir que core termine al cerrarse stdin (FR-008: ≤ 2 s),
    // ni siquiera uno que respeta la señal: core le pasa `work.signal`, que solo se cancela después de la escucha.
    const { parts, input, calls } = coreWith(cooperative);
    let exit: string | undefined;
    void runCore(parts, idle()).then((value) => {
      exit = value;
    });
    input.end(frame(request(1)));
    await turns(50);

    expect(exit).toBe('input-closed');
    expect(calls).toEqual(['closeInput']);
  });

  it('exits on Shutdown even if a request is still being handled', async () => {
    const { parts, input } = coreWith(cooperative);
    let exit: string | undefined;
    void runCore(parts, idle()).then((value) => {
      exit = value;
    });
    input.write(frame(request(1)));
    input.write(frame(shutdown(2)));
    await turns(50);

    expect(exit).toBe('shutdown');
  });

  it('ignores a Request that arrives after Shutdown and a second Shutdown', async () => {
    const { parts, input, replies, engine } = coreWith(instantRouter);
    input.end(Buffer.concat([frame(shutdown(1)), frame(shutdown(2)), frame(request(3))]));

    expect(await runCore(parts, idle())).toBe('shutdown');
    expect(replies).toHaveLength(0);
    // A engine le llega un solo Shutdown.
    expect(engine.sent.filter((command) => command.type === 'Shutdown')).toHaveLength(1);
  });

  it('resolves (does not reject) when the shell pipe errors mid-frame, and still stops engine', async () => {
    const { parts, input, calls } = coreWith(instantRouter);
    const outcome = runCore(parts, idle())
      .then((value) => ({ settled: 'resolved' as const, value }))
      .catch((error: unknown) => ({ settled: 'rejected' as const, error }));
    input.write(frame(request(1)).subarray(0, 6));
    input.destroy(new Error('read EIO'));

    expect((await outcome).settled).toBe('resolved');
    expect(calls).toEqual(['closeInput']);
  });
});

describe('runEngine adversarial', () => {
  it('resolves (does not reject) when its stdin pipe errors', async () => {
    const input = new PassThrough();
    const output = new PassThrough();
    output.resume();
    const timer = new ManualTimer();
    let n = 0;
    const outcome = runEngine(
      {
        channel: new FramedJsonChannel<EngineCommand, EngineEvent>({
          input,
          output,
          format,
          decode: decodeEngineCommand,
        }),
        timer: timer.timer,
        nextMessageId: () => id((n += 1)),
        logger: new RecordingLogger(),
      },
      idle(),
    )
      .then((value) => ({ settled: 'resolved' as const, value }))
      .catch((error: unknown) => ({ settled: 'rejected' as const, error }));
    input.destroy(new Error('read EIO'));

    expect((await outcome).settled).toBe('resolved');
    expect(timer.cancelled).toBe(true);
  });
});
