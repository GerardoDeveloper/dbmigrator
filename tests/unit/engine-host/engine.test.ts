// Ciclo de vida de engine (012 T002 y T003, FR-005): late al arrancar y cada 2 s, termina en orden con Shutdown o con
// el cierre de stdin, y ante un canal roto avisa con FatalError de código fijo y sale con 1.
import { describe, expect, it } from 'vitest';

import { ENGINE_EXIT_CODES, runEngine, type EngineParts } from '@engine-host/engine';
import { HEARTBEAT_INTERVAL_MS } from '@engine-host/heartbeat';
import { PROTOCOL_VERSION, type EngineCommand, type EngineEvent } from '@engine-host/protocol';

import { RecordingLogger } from '../../support/logger.ts';
import { FakeChannel, ManualTimer } from '../../support/message-channel.ts';

function setup(): {
  parts: EngineParts;
  channel: FakeChannel<EngineCommand, EngineEvent>;
  timer: ManualTimer;
  logger: RecordingLogger;
} {
  const channel = new FakeChannel<EngineCommand, EngineEvent>();
  const timer = new ManualTimer();
  const logger = new RecordingLogger();
  let id = 0;
  const nextMessageId = (): string => {
    id += 1;
    return `00000000-0000-7000-8000-${String(id).padStart(12, '0')}`;
  };
  return { parts: { channel, timer: timer.timer, nextMessageId, logger }, channel, timer, logger };
}

const command = (type: EngineCommand['type']): EngineCommand =>
  type === 'Ack'
    ? {
        protocolVersion: PROTOCOL_VERSION,
        messageId: crypto.randomUUID(),
        type,
        payload: { ackedMessageId: crypto.randomUUID() },
      }
    : { protocolVersion: PROTOCOL_VERSION, messageId: crypto.randomUUID(), type, payload: {} };

const idle = (): AbortSignal => new AbortController().signal;

describe('runEngine', () => {
  it('beats at start and on every 2 s tick', async () => {
    const { parts, channel, timer } = setup();
    const running = runEngine(parts, idle());
    timer.tick();
    timer.tick();
    await channel.sentCount(3);
    channel.end();
    await running;

    expect(timer.period).toBe(HEARTBEAT_INTERVAL_MS);
    expect(HEARTBEAT_INTERVAL_MS).toBe(2_000);
    expect(channel.sent.map((event) => event.type)).toEqual(['Heartbeat', 'Heartbeat', 'Heartbeat']);
    expect(new Set(channel.sent.map((event) => event.messageId)).size).toBe(3);
  });

  it('ends with shutdown on Shutdown and stops beating', async () => {
    const { parts, channel, timer } = setup();
    const running = runEngine(parts, idle());
    channel.deliver(command('Shutdown'));

    expect(await running).toBe('shutdown');
    expect(timer.cancelled).toBe(true);
    expect(ENGINE_EXIT_CODES.shutdown).toBe(0);
  });

  it('ends with input-closed when stdin closes', async () => {
    const { parts, channel } = setup();
    const running = runEngine(parts, idle());
    channel.end();

    expect(await running).toBe('input-closed');
    expect(ENGINE_EXIT_CODES['input-closed']).toBe(0);
  });

  it('reports a broken channel with a FatalError that carries only the code, and exits with 1', async () => {
    const { parts, channel, logger } = setup();
    const running = runEngine(parts, idle());
    channel.fail('FRAME_BAD_MAGIC');

    expect(await running).toBe('channel-failed');
    expect(ENGINE_EXIT_CODES['channel-failed']).toBe(1);
    expect(channel.sent.at(-1)).toMatchObject({ type: 'FatalError', payload: { code: 'FRAME_BAD_MAGIC' } });
    expect(logger.entries).toContainEqual({ level: 'error', msg: 'engine channel failed', fields: undefined });
  });

  it('treats a cancelled listen as a closed input, without FatalError', async () => {
    const { parts, channel } = setup();
    const controller = new AbortController();
    const running = runEngine(parts, controller.signal);
    controller.abort();

    expect(await running).toBe('input-closed');
    expect(channel.sent.map((event) => event.type)).toEqual(['Heartbeat']);
  });

  it.each(['Pause', 'Resume', 'Cancel', 'EmergencyStop', 'Ack'] as const)(
    'logs and ignores %s while there is no run',
    async (type) => {
      const { parts, channel, logger } = setup();
      const running = runEngine(parts, idle());
      channel.deliver(command(type));
      channel.end();

      expect(await running).toBe('input-closed');
      expect(logger.entries.map((entry) => entry.msg)).toContain('engine command ignored: no run in progress');
    },
  );

  it('stops beating once the destination is closed', async () => {
    const { parts, channel, timer } = setup();
    channel.sendResult = { ok: false, error: { code: 'FRAME_SINK_CLOSED' } };
    const running = runEngine(parts, idle());
    await channel.sentCount(1);
    await Promise.resolve();
    timer.tick();
    channel.end();
    await running;

    expect(timer.cancelled).toBe(true);
    expect(channel.sent).toHaveLength(1);
  });

  it('keeps beating after a write that was only aborted', async () => {
    const { parts, channel, timer } = setup();
    channel.sendResult = { ok: false, error: { code: 'FRAME_ABORTED' } };
    const running = runEngine(parts, idle());
    await channel.sentCount(1);
    timer.tick();
    await channel.sentCount(2);
    channel.end();
    await running;

    expect(channel.sent).toHaveLength(2);
  });
});
