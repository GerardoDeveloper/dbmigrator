// Ciclo de vida de `core` (012 T002 y T003, FR-001, FR-005): lanza `engine`, atiende los pedidos IPC que reenvía el
// shell por el canal enmarcado de stdin/stdout y, con `Shutdown` del shell o el cierre de stdin, cierra `engine` en
// orden (`Shutdown` y fin de su stdin) antes de terminar. Un canal del shell roto es fatal: termina con código 1. La
// supervisión de `engine` (latidos vencidos, reinicios, huérfanos) es de 001 T025 (b) y 012 T005.
import type { Logger } from '@application/ports/Logger';
import { PROTOCOL_VERSION, type EngineCommand, type EngineEvent } from '@engine-host/protocol';
import type { ChildExit } from '@infrastructure/system/ChildProcessLauncher';
import type { ListenStep, MessageChannel } from '@infrastructure/system/FramedJsonChannel';
import type { IpcResult } from '@shared/contracts/ipc';

import type { IpcRouter } from './ipc/router';
import { SHELL_PROTOCOL_VERSION, type CoreReply, type ShellCommand } from './shell-protocol';

/** `engine` en marcha visto desde `core`: su canal, el cierre de su stdin y su final. */
export interface EngineLink {
  readonly channel: MessageChannel<EngineEvent, EngineCommand>;
  readonly exited: Promise<ChildExit>;
  closeInput(): void;
}

/** Lo que usa el ciclo de vida, armado por el composition root. */
export interface CoreParts {
  readonly shell: MessageChannel<ShellCommand, CoreReply>;
  readonly startEngine: () => EngineLink;
  readonly router: IpcRouter;
  readonly nextMessageId: () => string;
  readonly logger: Logger;
}

/** Cómo terminó `core`. */
export type CoreExit = 'shutdown' | 'input-closed' | 'channel-failed';

/** Código de salida de cada final: 0 si fue ordenado, 1 si el canal del shell se rompió. */
export const CORE_EXIT_CODES: Readonly<Record<CoreExit, number>> = {
  shutdown: 0,
  'input-closed': 0,
  'channel-failed': 1,
};

export async function runCore(parts: CoreParts, signal: AbortSignal): Promise<CoreExit> {
  const engine = parts.startEngine();
  // Corta los pedidos en curso y la escucha de `engine` cuando `core` termina.
  const work = new AbortController();
  const engineEvents = engine.channel.listen((event) => onEngineEvent(parts.logger, event), work.signal);
  const state = { shutdown: false };
  const result = await parts.shell.listen(async (command) => {
    if (command.type === 'Shutdown') {
      state.shutdown = true;
      return 'stop';
    }
    const outcome = await parts.router.dispatch(command.payload.channel, command.payload.request, work.signal);
    await parts.shell.send(response(parts.nextMessageId(), command.messageId, outcome), work.signal);
    return 'continue';
  }, signal);
  await stopEngine(parts, engine, work.signal);
  work.abort();
  const engineResult = await engineEvents;
  if (!engineResult.ok && engineResult.error.code !== 'FRAME_ABORTED') parts.logger.error('engine channel failed');
  if (!result.ok && result.error.code !== 'FRAME_ABORTED') {
    parts.logger.error('shell channel failed');
    return 'channel-failed';
  }
  return state.shutdown ? 'shutdown' : 'input-closed';
}

function onEngineEvent(logger: Logger, event: EngineEvent): ListenStep {
  // El latido lo consume el supervisor de 001 T025 (b); hoy alcanza con leerlo para que la tubería no se llene.
  if (event.type === 'FatalError') logger.error('engine reported a fatal error');
  return 'continue';
}

async function stopEngine(parts: CoreParts, engine: EngineLink, signal: AbortSignal): Promise<void> {
  const shutdown: EngineCommand = {
    protocolVersion: PROTOCOL_VERSION,
    messageId: parts.nextMessageId(),
    type: 'Shutdown',
    payload: {},
  };
  // Si `engine` ya murió, el envío falla con el destino cerrado y el cierre sigue igual.
  await engine.channel.send(shutdown, signal);
  engine.closeInput();
  const exit = await engine.exited;
  if (exit.kind === 'spawnFailed') parts.logger.error('engine did not start');
}

function response(messageId: string, requestId: string, result: IpcResult<unknown>): CoreReply {
  return { protocolVersion: SHELL_PROTOCOL_VERSION, messageId, type: 'Response', payload: { requestId, result } };
}
