// Ciclo de vida de `engine` (012 T002 y T003, FR-005): late cada 2 s, atiende los comandos de `core` y termina en
// orden con `Shutdown` o cuando se cierra su stdin. Un canal roto (trama o mensaje inválido) es fatal: avisa con un
// `FatalError` de código fijo y termina con código 1 para que el supervisor lo reinicie (§15.4, 001 T025 (b)). Todavía
// no hay Run: los comandos de un Run (Pause, Resume, Cancel, EmergencyStop, Ack) se registran y se ignoran hasta 007.
import type { Logger } from '@application/ports/Logger';
import type { MessageChannel } from '@infrastructure/system/FramedJsonChannel';

import { startHeartbeat, type Heartbeat, type RepeatingTimer } from './heartbeat';
import { PROTOCOL_VERSION, type EngineCommand, type EngineEvent } from './protocol';

/** Lo que el ciclo de vida usa, armado por el composition root. */
export interface EngineParts {
  readonly channel: MessageChannel<EngineCommand, EngineEvent>;
  readonly timer: RepeatingTimer;
  readonly nextMessageId: () => string;
  readonly logger: Logger;
}

/** Cómo terminó `engine`. */
export type EngineExit = 'shutdown' | 'input-closed' | 'channel-failed';

/** Código de salida de cada final: 0 si fue ordenado, 1 si el canal se rompió. */
export const ENGINE_EXIT_CODES: Readonly<Record<EngineExit, number>> = {
  shutdown: 0,
  'input-closed': 0,
  'channel-failed': 1,
};

export async function runEngine(parts: EngineParts, signal: AbortSignal): Promise<EngineExit> {
  // Corta las escrituras que quedaron esperando `drain` cuando el ciclo termina.
  const sending = new AbortController();
  const state = { shutdown: false };
  const heartbeat = beatUntilClosed(parts, sending.signal);
  const result = await parts.channel.listen((command) => {
    if (command.type === 'Shutdown') {
      state.shutdown = true;
      return 'stop';
    }
    parts.logger.warn('engine command ignored: no run in progress');
    return 'continue';
  }, signal);
  heartbeat.stop();
  if (!result.ok && result.error.code !== 'FRAME_ABORTED') {
    parts.logger.error('engine channel failed');
    await parts.channel.send(fatalErrorEvent(parts.nextMessageId(), result.error.code), sending.signal);
    sending.abort();
    return 'channel-failed';
  }
  sending.abort();
  return state.shutdown ? 'shutdown' : 'input-closed';
}

function beatUntilClosed(parts: EngineParts, signal: AbortSignal): Heartbeat {
  const state: { heartbeat?: Heartbeat; closed: boolean } = { closed: false };
  const beat = async (): Promise<void> => {
    if (state.closed) return;
    const sent = await parts.channel.send(heartbeatEvent(parts.nextMessageId()), signal);
    // Sin destino no tiene sentido seguir latiendo: `core` se fue y el cierre de stdin termina el ciclo.
    if (!sent.ok && sent.error.code === 'FRAME_SINK_CLOSED') {
      state.closed = true;
      state.heartbeat?.stop();
    }
  };
  state.heartbeat = startHeartbeat(parts.timer, () => {
    void beat();
  });
  return state.heartbeat;
}

function heartbeatEvent(messageId: string): EngineEvent {
  return { protocolVersion: PROTOCOL_VERSION, messageId, type: 'Heartbeat', payload: {} };
}

function fatalErrorEvent(messageId: string, code: string): EngineEvent {
  return { protocolVersion: PROTOCOL_VERSION, messageId, type: 'FatalError', payload: { code } };
}
