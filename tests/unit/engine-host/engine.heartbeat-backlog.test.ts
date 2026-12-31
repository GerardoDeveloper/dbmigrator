// Latidos con core sin leer (012 T002, §15.4): si el latido anterior sigue esperando `drain`, el nuevo lo reemplaza
// (el viejo se cancela sin escribir), así nunca hay más de un latido en espera aunque core deje de leer.
import { describe, expect, it } from 'vitest';

import { runEngine } from '@engine-host/engine';
import type { EngineCommand, EngineEvent } from '@engine-host/protocol';
import type { ChannelSendError, ListenStep, JsonMessageChannel } from '@infrastructure/system/FramedJsonChannel';
import type { Result } from '@shared/result';

import { RecordingLogger } from '../../support/logger.ts';
import { ManualTimer } from '../../support/message-channel.ts';

// Canal cuyo destino nunca se vacía: cada envío espera hasta que se cancela su señal.
class StuckChannel implements JsonMessageChannel<EngineCommand, EngineEvent> {
  waiting = 0;
  maxWaiting = 0;
  #end: (() => void) | undefined;

  listen(_onMessage: (message: EngineCommand) => ListenStep, signal: AbortSignal): Promise<Result<void, never>> {
    return new Promise((resolve) => {
      this.#end = () => {
        resolve({ ok: true, value: undefined });
      };
      signal.addEventListener('abort', () => {
        resolve({ ok: true, value: undefined });
      });
    });
  }

  send(_message: EngineEvent, signal: AbortSignal): Promise<Result<void, ChannelSendError>> {
    this.waiting += 1;
    this.maxWaiting = Math.max(this.maxWaiting, this.waiting);
    return new Promise((resolve) => {
      signal.addEventListener('abort', () => {
        this.waiting -= 1;
        resolve({ ok: false, error: { code: 'FRAME_ABORTED' } });
      });
    });
  }

  end(): void {
    this.#end?.();
  }
}

describe('runEngine heartbeat backlog', () => {
  it('keeps at most one heartbeat waiting when core does not read', async () => {
    const channel = new StuckChannel();
    const timer = new ManualTimer();
    let n = 0;
    const running = runEngine(
      { channel, timer: timer.timer, nextMessageId: () => String((n += 1)), logger: new RecordingLogger() },
      new AbortController().signal,
    );
    for (let tick = 0; tick < 50; tick += 1) timer.tick();
    await new Promise<void>((resolve) => setImmediate(resolve));

    expect(channel.maxWaiting).toBe(1);
    expect(channel.waiting).toBe(1);
    channel.end();
    expect(await running).toBe('input-closed');
    expect(channel.waiting).toBe(0);
  });
});
