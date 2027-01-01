// Cierre de engine con tope (012 T005, FR-008): si engine no termina dentro de ENGINE_STOP_GRACE_MS tras Shutdown y el
// cierre de su stdin (por ejemplo, con el bucle de eventos bloqueado), core lo mata con SIGKILL, espera su final con
// otro tope y lo registra. Un engine que termina solo no se mata. Dobles sin tuberías; los plazos son los reales.
import { describe, expect, it } from 'vitest';

import type { EngineCommand, EngineEvent } from '@engine-host/protocol';
import type { ChildExit } from '@infrastructure/system/ChildProcessLauncher';
import type { ChannelSendError, ListenStep, JsonMessageChannel } from '@infrastructure/system/FramedJsonChannel';
import { runCore, type CoreParts, type EngineLink } from '@main/core';
import { createAppInfoHandler } from '@main/ipc/controllers/app-info';
import { createIpcRouter } from '@main/ipc/router';
import type { CoreResponse, ShellCommand } from '@main/shell-protocol';
import type { Result } from '@shared/result';

import { RecordingLogger } from '../../support/logger.ts';
import { FakeChannel } from '../../support/message-channel.ts';
import { ignoreLogWrite } from '../../support/ipc-handlers.ts';

const INFO = {
  version: '1.0.0',
  os: { platform: 'linux', release: '6', arch: 'x64' },
  dataPaths: { userData: '/d', logs: '/l', temp: '/t' },
  secretsBackend: 'os_keystore',
} as const;
const KILLED: ChildExit = { kind: 'exited', code: null, signal: 'SIGKILL' };

// Canal de un engine con el bucle bloqueado: nunca entrega eventos y cada envío espera `drain` hasta que se cancela.
class StuckChannel implements JsonMessageChannel<EngineEvent, EngineCommand> {
  readonly sent: EngineCommand[] = [];

  listen(_onMessage: (message: EngineEvent) => ListenStep, signal: AbortSignal) {
    return new Promise<Result<void, { readonly code: 'FRAME_ABORTED' }>>((resolve) => {
      signal.addEventListener('abort', () => {
        resolve({ ok: false, error: { code: 'FRAME_ABORTED' } });
      });
    });
  }

  send(message: EngineCommand, signal: AbortSignal): Promise<Result<void, ChannelSendError>> {
    this.sent.push(message);
    return new Promise((resolve) => {
      signal.addEventListener('abort', () => {
        resolve({ ok: false, error: { code: 'FRAME_ABORTED' } });
      });
    });
  }
}

interface Engine {
  readonly link: EngineLink;
  readonly channel: StuckChannel;
  readonly calls: string[];
}

// `onKill`: qué hace el proceso con SIGKILL; por defecto termina con la señal.
function hungEngine(onKill: 'dies' | 'never-reaped' = 'dies'): Engine {
  const calls: string[] = [];
  let finish: (exit: ChildExit) => void = () => undefined;
  const exited = new Promise<ChildExit>((resolve) => {
    finish = resolve;
  });
  const channel = new StuckChannel();
  const link: EngineLink = {
    channel,
    exited,
    closeInput: () => {
      calls.push('closeInput');
    },
    kill: () => {
      calls.push('kill');
      if (onKill === 'dies') finish(KILLED);
    },
  };
  return { link, channel, calls };
}

function parts(engine: EngineLink, shell: FakeChannel<ShellCommand, CoreResponse>, logger: RecordingLogger): CoreParts {
  let n = 0;
  return {
    shell,
    logger,
    router: createIpcRouter({ 'app:getInfo': createAppInfoHandler(INFO), 'log:write': ignoreLogWrite }, logger),
    nextMessageId: () => `00000000-0000-7000-8000-${String((n += 1)).padStart(12, '0')}`,
    startEngine: () => engine,
  };
}

describe('runCore with an engine that does not stop', () => {
  it('kills engine after the grace period when stdin closes, and logs that it had to', async () => {
    const engine = hungEngine();
    const shell = new FakeChannel<ShellCommand, CoreResponse>();
    const logger = new RecordingLogger();
    shell.end();

    expect(await runCore(parts(engine.link, shell, logger), new AbortController().signal)).toBe('input-closed');
    expect(engine.calls).toEqual(['closeInput', 'kill']);
    expect(logger.entries.map((entry) => entry.msg)).toContain('engine did not stop in time: killed');
  });

  it('kills engine on Shutdown too, even if the Shutdown frame never leaves', async () => {
    const engine = hungEngine();
    const shell = new FakeChannel<ShellCommand, CoreResponse>();
    const logger = new RecordingLogger();
    shell.deliver({
      protocolVersion: 1,
      messageId: '0190a3b4-0000-7000-8000-0000000000aa',
      type: 'Shutdown',
      payload: {},
    });

    expect(await runCore(parts(engine.link, shell, logger), new AbortController().signal)).toBe('shutdown');
    expect(engine.channel.sent.map((command) => command.type)).toEqual(['Shutdown']);
    expect(engine.calls).toEqual(['closeInput', 'kill']);
  });

  it('does not wait forever when the killed engine is not reaped', async () => {
    const engine = hungEngine('never-reaped');
    const shell = new FakeChannel<ShellCommand, CoreResponse>();
    const logger = new RecordingLogger();
    shell.end();

    expect(await runCore(parts(engine.link, shell, logger), new AbortController().signal)).toBe('input-closed');
    expect(engine.calls).toEqual(['closeInput', 'kill']);
    expect(logger.entries.map((entry) => entry.msg)).toContain('engine did not stop in time: killed');
  });

  it('does not kill an engine that never started', async () => {
    const calls: string[] = [];
    const shell = new FakeChannel<ShellCommand, CoreResponse>();
    const logger = new RecordingLogger();
    const engine: EngineLink = {
      channel: new FakeChannel<EngineEvent, EngineCommand>(),
      exited: Promise.resolve({ kind: 'spawnFailed' }),
      closeInput: () => {
        calls.push('closeInput');
      },
      kill: () => {
        calls.push('kill');
      },
    };
    shell.end();

    expect(await runCore(parts(engine, shell, logger), new AbortController().signal)).toBe('input-closed');
    expect(calls).toEqual(['closeInput']);
    expect(logger.entries.map((entry) => entry.msg)).toContain('engine did not start');
    expect(logger.entries.map((entry) => entry.msg)).not.toContain('engine did not stop in time: killed');
  });
});
