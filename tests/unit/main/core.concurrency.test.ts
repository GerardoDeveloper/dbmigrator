// Pedidos concurrentes de core (012 FR-001, FR-005, FR-008): un pedido lento no frena la escucha del shell, los pedidos
// en curso tienen tope (con el tope lleno no se lee más: contrapresión) y, al cerrar, los pedidos que siguen en curso se
// cancelan y quedan sin respuesta. Sin reloj: se dejan correr vueltas del bucle de eventos.
import { describe, expect, it } from 'vitest';

import type { EngineCommand, EngineEvent } from '@engine-host/protocol';
import { runCore, type CoreParts } from '@main/core';
import type { IpcRouter } from '@main/ipc/router';
import type { CoreReply, ShellCommand } from '@main/shell-protocol';
import type { IpcResult } from '@shared/contracts/ipc';

import { RecordingLogger } from '../../support/logger.ts';
import { FakeChannel } from '../../support/message-channel.ts';

const id = (n: number): string => `0190a3b4-0000-7000-8000-${String(n).padStart(12, '0')}`;
const request = (n: number, channel = 'slow'): ShellCommand => ({
  protocolVersion: 1,
  messageId: id(n),
  type: 'Request',
  payload: { channel, request: {} },
});

async function turns(count: number): Promise<void> {
  for (let index = 0; index < count; index += 1) await new Promise<void>((resolve) => setImmediate(resolve));
}

// Router cuyos pedidos `slow` quedan colgados (ignoran la señal) hasta que la prueba los suelta; `fast` contesta ya.
function heldRouter(): { router: IpcRouter; started: string[]; releaseAll: () => void } {
  const started: string[] = [];
  const waiting: (() => void)[] = [];
  const done: IpcResult<unknown> = { ok: true, data: {} };
  return {
    started,
    releaseAll: () => {
      for (const release of waiting.splice(0)) release();
    },
    router: {
      dispatch: (channel) => {
        started.push(String(channel));
        if (channel === 'fast') return Promise.resolve(done);
        return new Promise((resolve) => waiting.push(() => { resolve(done); }));
      },
    },
  };
}

function setup(router: IpcRouter) {
  const shell = new FakeChannel<ShellCommand, CoreReply>();
  const engine = new FakeChannel<EngineEvent, EngineCommand>();
  let n = 500;
  const parts: CoreParts = {
    shell,
    router,
    logger: new RecordingLogger(),
    nextMessageId: () => id((n += 1)),
    startEngine: () => ({
      channel: engine,
      exited: Promise.resolve({ kind: 'exited', code: 0, signal: null }),
      closeInput: () => {
        engine.end();
      },
    }),
  };
  return { parts, shell };
}

describe('runCore concurrency', () => {
  it('answers a fast request while a slow one is still running', async () => {
    const held = heldRouter();
    const { parts, shell } = setup(held.router);
    const running = runCore(parts, new AbortController().signal);
    shell.deliver(request(1));
    shell.deliver(request(2, 'fast'));
    await shell.sentCount(1);

    expect(shell.sent.map((reply) => reply.payload.requestId)).toEqual([id(2)]);
    shell.end();
    expect(await running).toBe('input-closed');
  });

  it('stops reading at 8 requests in flight and reads again when one ends', async () => {
    const held = heldRouter();
    const { parts, shell } = setup(held.router);
    const running = runCore(parts, new AbortController().signal);
    for (let n = 1; n <= 10; n += 1) shell.deliver(request(n));
    await turns(20);
    expect(held.started).toHaveLength(8);

    held.releaseAll();
    await turns(20);
    expect(held.started).toHaveLength(10);
    held.releaseAll();
    shell.end();
    expect(await running).toBe('input-closed');
    expect(shell.sent).toHaveLength(10);
  });

  it('leaves requests still running at shutdown without a response, even if they answer later', async () => {
    const held = heldRouter();
    const { parts, shell } = setup(held.router);
    shell.deliver(request(1));
    shell.deliver({ protocolVersion: 1, messageId: id(2), type: 'Shutdown', payload: {} });

    expect(await runCore(parts, new AbortController().signal)).toBe('shutdown');
    held.releaseAll();
    await turns(5);
    expect(shell.sent).toEqual([]);
  });
});
