// Ciclo de vida de core (012 T002 y T003, FR-001, FR-005): responde cada pedido del shell con el requestId del pedido,
// y con Shutdown o el cierre de stdin cierra engine en orden (Shutdown, fin de su stdin y espera de su final).
import { describe, expect, it } from 'vitest';

import type { EngineCommand, EngineEvent } from '@engine-host/protocol';
import type { ChildExit } from '@infrastructure/system/ChildProcessLauncher';
import { CORE_EXIT_CODES, runCore, type CoreParts } from '@main/core';
import { createAppInfoHandler } from '@main/ipc/controllers/app-info';
import { createIpcRouter } from '@main/ipc/router';
import type { CoreResponse, ShellCommand } from '@main/shell-protocol';

import { RecordingLogger } from '../../support/logger.ts';
import { FakeChannel } from '../../support/message-channel.ts';
import { ignoreLogWrite } from '../../support/ipc-handlers.ts';

const INFO = {
  version: '1.0.0',
  os: { platform: 'linux', release: '6', arch: 'x64' },
  dataPaths: { userData: '/d', logs: '/l', temp: '/t' },
  secretsBackend: 'os_keystore',
} as const;
const REQUEST_ID = '0190a3b4-0000-7000-8000-0000000000aa';

function setup(exit: ChildExit = { kind: 'exited', code: 0, signal: null }) {
  const shell = new FakeChannel<ShellCommand, CoreResponse>();
  const engine = new FakeChannel<EngineEvent, EngineCommand>();
  const logger = new RecordingLogger();
  const calls: string[] = [];
  let id = 0;
  const parts: CoreParts = {
    shell,
    logger,
    router: createIpcRouter({ 'app:getInfo': createAppInfoHandler(INFO), 'log:write': ignoreLogWrite }, logger),
    nextMessageId: () => `00000000-0000-7000-8000-${String((id += 1)).padStart(12, '0')}`,
    startEngine: () => {
      calls.push('start');
      return {
        channel: engine,
        exited: Promise.resolve(exit),
        closeInput: () => {
          calls.push('closeInput');
          engine.end();
        },
        kill: () => {
          calls.push('kill');
        },
      };
    },
  };
  return { parts, shell, engine, logger, calls };
}

const request = (channel: string): ShellCommand => ({
  protocolVersion: 1,
  messageId: REQUEST_ID,
  type: 'Request',
  payload: { channel, request: {} },
});
const shutdown: ShellCommand = { protocolVersion: 1, messageId: REQUEST_ID, type: 'Shutdown', payload: {} };
const idle = (): AbortSignal => new AbortController().signal;

describe('runCore', () => {
  it('answers app:getInfo with the request id of the request', async () => {
    const { parts, shell } = setup();
    shell.deliver(request('app:getInfo'));
    shell.end();
    await runCore(parts, idle());

    expect(shell.sent).toEqual([
      {
        protocolVersion: 1,
        messageId: expect.any(String) as string,
        type: 'Response',
        payload: { requestId: REQUEST_ID, result: { ok: true, data: INFO } },
      },
    ]);
  });

  it('answers an unknown channel with IPC_UNKNOWN_CHANNEL', async () => {
    const { parts, shell } = setup();
    shell.deliver(request('app:steal'));
    shell.end();
    await runCore(parts, idle());

    expect(shell.sent[0]?.payload.result).toEqual({
      ok: false,
      error: { code: 'IPC_UNKNOWN_CHANNEL', message: 'Unknown IPC channel' },
    });
  });

  it('on Shutdown sends Shutdown to engine, closes its stdin and waits for it', async () => {
    const { parts, shell, engine, calls } = setup();
    shell.deliver(shutdown);

    expect(await runCore(parts, idle())).toBe('shutdown');
    expect(engine.sent.map((command) => command.type)).toEqual(['Shutdown']);
    expect(calls).toEqual(['start', 'closeInput']);
    expect(CORE_EXIT_CODES.shutdown).toBe(0);
  });

  it('closes engine the same way when stdin closes', async () => {
    const { parts, shell, engine } = setup();
    shell.end();

    expect(await runCore(parts, idle())).toBe('input-closed');
    expect(engine.sent.map((command) => command.type)).toEqual(['Shutdown']);
    expect(CORE_EXIT_CODES['input-closed']).toBe(0);
  });

  it('ends with channel-failed on a broken shell channel, after closing engine', async () => {
    const { parts, shell, engine, logger } = setup();
    shell.fail('FRAME_TRUNCATED');

    expect(await runCore(parts, idle())).toBe('channel-failed');
    expect(CORE_EXIT_CODES['channel-failed']).toBe(1);
    expect(engine.sent.map((command) => command.type)).toEqual(['Shutdown']);
    expect(logger.entries.map((entry) => entry.msg)).toContain('shell channel failed');
  });

  it('treats a cancelled shell listen as a closed input', async () => {
    const { parts } = setup();

    expect(await runCore(parts, AbortSignal.abort())).toBe('input-closed');
  });

  it('logs a FatalError from engine and keeps serving', async () => {
    const { parts, shell, engine, logger } = setup();
    engine.deliver({ protocolVersion: 1, messageId: REQUEST_ID, type: 'Heartbeat', payload: {} });
    engine.deliver({
      protocolVersion: 1,
      messageId: REQUEST_ID,
      type: 'FatalError',
      payload: { code: 'FRAME_BAD_MAGIC' },
    });
    shell.deliver(request('app:getInfo'));
    shell.end();

    expect(await runCore(parts, idle())).toBe('input-closed');
    expect(logger.entries.filter((entry) => entry.msg === 'engine reported a fatal error')).toHaveLength(1);
    expect(shell.sent).toHaveLength(1);
  });

  it('logs a broken engine channel', async () => {
    const { parts, shell, engine, logger } = setup();
    engine.fail('FRAME_BAD_MAGIC');
    shell.end();
    await runCore(parts, idle());

    expect(logger.entries.map((entry) => entry.msg)).toContain('engine channel failed');
  });

  it('logs an engine that did not start', async () => {
    const { parts, shell, logger } = setup({ kind: 'spawnFailed' });
    shell.end();
    await runCore(parts, idle());

    expect(logger.entries.map((entry) => entry.msg)).toContain('engine did not start');
  });
});
