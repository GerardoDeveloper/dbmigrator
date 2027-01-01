// test-breaker de 012 T005 (FR-008): el corte de stopEngine (500 ms + SIGKILL + 200 ms) con dobles. Ataca la carrera
// de un engine que termina bien justo cuando vence el plazo (¿se informa «killed» sin haberlo matado?), un kill que no
// se puede enviar, la señal de afuera cancelada, pedidos del shell trabados que ignoran la señal y el tope total que
// tiene que dejar 1 s de los 2 s de FR-008 para vaciar stdout en index.ts. Plazos reales, sin dormir.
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
// index.ts deja 1 s de los 2 s de FR-008 para vaciar stdout: el cierre de engine tiene que caber en el resto.
const ENGINE_STOP_BUDGET_MS = 1000;

class StuckChannel implements JsonMessageChannel<EngineEvent, EngineCommand> {
  listen(_onMessage: (message: EngineEvent) => ListenStep, signal: AbortSignal) {
    return new Promise<Result<void, { readonly code: 'FRAME_ABORTED' }>>((resolve) => {
      signal.addEventListener('abort', () => {
        resolve({ ok: false, error: { code: 'FRAME_ABORTED' } });
      });
    });
  }

  send(_message: EngineCommand, signal: AbortSignal): Promise<Result<void, ChannelSendError>> {
    return new Promise((resolve) => {
      signal.addEventListener('abort', () => {
        resolve({ ok: false, error: { code: 'FRAME_ABORTED' } });
      });
    });
  }
}

// `onKill`: el final que llega cuando core llama a kill. `null`: el kill no hace nada y el proceso no termina nunca.
function engine(onKill: ChildExit | null, onClose?: ChildExit) {
  const calls: string[] = [];
  let finish: (exit: ChildExit) => void = () => undefined;
  const exited = new Promise<ChildExit>((resolve) => {
    finish = resolve;
  });
  const link: EngineLink = {
    channel: new StuckChannel(),
    exited,
    closeInput: () => {
      calls.push('closeInput');
      if (onClose !== undefined) finish(onClose);
    },
    kill: () => {
      calls.push('kill');
      if (onKill !== null) finish(onKill);
    },
  };
  return { link, calls };
}

interface Wiring {
  readonly shell: FakeChannel<ShellCommand, CoreResponse>;
  readonly logger: RecordingLogger;
  readonly hang?: boolean;
}

// `hang`: el handler de app:getInfo no responde nunca ni mira la señal.
function parts(link: EngineLink, { shell, logger, hang = false }: Wiring) {
  let n = 0;
  const appInfo = createAppInfoHandler(INFO);
  const result: CoreParts = {
    shell,
    logger,
    router: createIpcRouter(
      { 'app:getInfo': hang ? () => new Promise<never>(() => undefined) : appInfo, 'log:write': ignoreLogWrite },
      logger,
    ),
    nextMessageId: () => `00000000-0000-7000-8000-${String((n += 1)).padStart(12, '0')}`,
    startEngine: () => link,
  };
  return result;
}

const messages = (logger: RecordingLogger): string[] => logger.entries.map((entry) => entry.msg);

describe('stopEngine at the edge of its grace period', () => {
  it('does not report "killed" when engine had already exited cleanly and the kill had no effect', async () => {
    // Carrera: engine sale con 0 justo cuando vence el plazo; el SIGKILL llega a un proceso ya terminado.
    const { link, calls } = engine({ kind: 'exited', code: 0, signal: null });
    const shell = new FakeChannel<ShellCommand, CoreResponse>();
    const logger = new RecordingLogger();
    shell.end();

    expect(await runCore(parts(link, { shell, logger }), new AbortController().signal)).toBe('input-closed');
    expect(calls).toEqual(['closeInput', 'kill']);
    expect(messages(logger)).not.toContain('engine did not stop in time: killed');
  });

  it('reports a spawn failure that only surfaces after the grace period as "engine did not start", not as killed', async () => {
    // El error de arranque llega tarde (el SO tardó en avisar): no hubo proceso que matar.
    const { link, calls } = engine({ kind: 'spawnFailed' });
    const shell = new FakeChannel<ShellCommand, CoreResponse>();
    const logger = new RecordingLogger();
    shell.end();

    expect(await runCore(parts(link, { shell, logger }), new AbortController().signal)).toBe('input-closed');
    expect(calls).toEqual(['closeInput', 'kill']);
    expect(messages(logger)).toContain('engine did not start');
    expect(messages(logger)).not.toContain('engine did not stop in time: killed');
  });

  it('kills at most once and closes stdin before killing', async () => {
    const { link, calls } = engine(null);
    const shell = new FakeChannel<ShellCommand, CoreResponse>();
    shell.end();

    await runCore(parts(link, { shell, logger: new RecordingLogger() }), new AbortController().signal);
    expect(calls).toEqual(['closeInput', 'kill']);
  });

  it('does not kill an engine that exits when its stdin closes, even if the outer signal was cancelled', async () => {
    const { link, calls } = engine(null, { kind: 'exited', code: 0, signal: null });
    const shell = new FakeChannel<ShellCommand, CoreResponse>();
    const outer = new AbortController();
    outer.abort();

    await runCore(parts(link, { shell, logger: new RecordingLogger() }), outer.signal);
    expect(calls).toEqual(['closeInput']);
  });
});

describe('stopEngine total bound (FR-008)', () => {
  it('returns within the engine budget with a hung engine that is never reaped', async () => {
    const { link } = engine(null);
    const shell = new FakeChannel<ShellCommand, CoreResponse>();
    shell.end();
    const started = performance.now();

    await runCore(parts(link, { shell, logger: new RecordingLogger() }), new AbortController().signal);
    expect(performance.now() - started).toBeLessThan(ENGINE_STOP_BUDGET_MS);
  });

  it('returns within the engine budget with a hung engine and requests whose handlers ignore the signal', async () => {
    const { link } = engine(null);
    const shell = new FakeChannel<ShellCommand, CoreResponse>();
    for (let i = 0; i < 20; i += 1) {
      shell.deliver({
        protocolVersion: 1,
        messageId: `0190a3b4-0000-7000-8000-${String(i).padStart(12, '0')}`,
        type: 'Request',
        payload: { channel: 'app:getInfo', request: {} },
      });
    }
    shell.end();
    const started = performance.now();

    expect(
      await runCore(parts(link, { shell, logger: new RecordingLogger(), hang: true }), new AbortController().signal),
    ).toBe('input-closed');
    expect(performance.now() - started).toBeLessThan(ENGINE_STOP_BUDGET_MS);
  });
});
