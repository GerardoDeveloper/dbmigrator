// Pedidos concurrentes de core (012 FR-001, FR-005, FR-008): un pedido lento no frena la escucha del shell, los pedidos
// en curso tienen tope y el que lo excede se contesta enseguida con un error, así core nunca deja de leer y ve el
// `Shutdown` o el cierre de stdin aunque los pedidos estén trabados. Si el shell no lee, las respuestas pendientes
// también tienen tope. Al cerrar, los pedidos que siguen en curso se cancelan y quedan sin respuesta. Sin reloj: se
// dejan correr vueltas del bucle de eventos.
import { describe, expect, it } from 'vitest';

import type { EngineCommand, EngineEvent } from '@engine-host/protocol';
import type { FrameWriteError } from '@lib/framing';
import { runCore, type CoreParts } from '@main/core';
import type { IpcRouter } from '@main/ipc/router';
import type { CoreResponse, ShellCommand } from '@main/shell-protocol';
import type { IpcResult } from '@shared/contracts/ipc';
import type { Result } from '@shared/result';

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

// Shell que no lee: cada envío queda colgado hasta que core cancela su señal. `pending` cuenta los envíos colgados.
class StalledShell extends FakeChannel<ShellCommand, CoreResponse> {
  pending = 0;
  peak = 0;

  override send(message: CoreResponse, signal?: AbortSignal): Promise<Result<void, FrameWriteError>> {
    this.sent.push(message);
    this.pending += 1;
    this.peak = Math.max(this.peak, this.pending);
    return new Promise((resolve) => {
      signal?.addEventListener('abort', () => {
        this.pending -= 1;
        resolve({ ok: false, error: { code: 'FRAME_ABORTED' } });
      });
    });
  }
}

const SHUTDOWN: ShellCommand = { protocolVersion: 1, messageId: id(9999), type: 'Shutdown', payload: {} };

// Resultado de `runCore` sin esperarlo: queda `undefined` mientras no terminó.
function track(running: Promise<string>): { value: () => string | undefined } {
  let exit: string | undefined;
  void running.then((value) => {
    exit = value;
  });
  return { value: () => exit };
}

function setup(router: IpcRouter, shell = new FakeChannel<ShellCommand, CoreResponse>()) {
  const engine = new FakeChannel<EngineEvent, EngineCommand>();
  const logger = new RecordingLogger();
  let n = 500;
  const parts: CoreParts = {
    shell,
    router,
    logger,
    nextMessageId: () => id((n += 1)),
    startEngine: () => ({
      channel: engine,
      exited: Promise.resolve({ kind: 'exited', code: 0, signal: null }),
      closeInput: () => {
        engine.end();
      },
      kill: () => {
        throw new Error('engine exited on its own: kill must not be called');
      },
    }),
  };
  return { parts, shell, logger };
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

  it('answers a request over the limit of 8 at once with IPC_INTERNAL and admits again when one ends', async () => {
    const held = heldRouter();
    const { parts, shell } = setup(held.router);
    const running = runCore(parts, new AbortController().signal);
    for (let n = 1; n <= 10; n += 1) shell.deliver(request(n));
    await shell.sentCount(2);

    expect(held.started).toHaveLength(8);
    expect(shell.sent.map((reply) => [reply.payload.requestId, reply.payload.result])).toEqual(
      [9, 10].map((n) => [id(n), { ok: false, error: { code: 'IPC_INTERNAL', message: 'Internal error' } }]),
    );
    held.releaseAll();
    await shell.sentCount(10);
    shell.deliver(request(11));
    await turns(20);
    expect(held.started).toHaveLength(9);
    held.releaseAll();
    shell.end();
    expect(await running).toBe('input-closed');
    expect(shell.sent).toHaveLength(11);
  });

  it.each([
    [
      'stdin closes',
      (shell: FakeChannel<ShellCommand, CoreResponse>) => {
        shell.end();
      },
      'input-closed',
    ],
    [
      'Shutdown arrives',
      (shell: FakeChannel<ShellCommand, CoreResponse>) => {
        shell.deliver(SHUTDOWN);
      },
      'shutdown',
    ],
  ])('exits when %s after 8 requests that never answer and more behind them', async (_case, close, expected) => {
    // Los handlers ignoran la señal y nunca contestan: core tiene que seguir leyendo para ver el cierre (FR-008).
    const held = heldRouter();
    const { parts, shell } = setup(held.router);
    const exit = track(runCore(parts, new AbortController().signal));
    for (let n = 1; n <= 12; n += 1) shell.deliver(request(n));
    close(shell);
    await turns(50);

    expect(exit.value()).toBe(expected);
    expect(held.started).toHaveLength(8);
  });

  it.each([[100], [1000]])(
    'keeps at most 64 replies pending when the shell does not read, with %i requests over the limit',
    async (overflow) => {
      const held = heldRouter();
      const shell = new StalledShell();
      const { parts, logger } = setup(held.router, shell);
      const exit = track(runCore(parts, new AbortController().signal));
      for (let n = 1; n <= 8 + overflow; n += 1) shell.deliver(request(n));
      await turns(50);

      // El tope no depende de cuántos pedidos mandó el shell: N y 10·N dejan la misma cantidad colgada.
      expect(shell.peak).toBe(64);
      expect(logger.entries.filter((entry) => entry.level === 'warn')).toHaveLength(1);
      shell.end();
      await turns(50);
      expect(exit.value()).toBe('input-closed');
      expect(shell.pending).toBe(0);
    },
  );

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
