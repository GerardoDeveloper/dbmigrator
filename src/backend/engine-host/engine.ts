// Ciclo de vida de `engine` (012 T002 y T003, FR-005): late cada 2 s, atiende los comandos de `core` y termina en
// orden con `Shutdown` o cuando se cierra su stdin. Un canal roto (trama o mensaje inválido) es fatal: avisa con un
// `FatalError` de código fijo y termina con código 1 para que el supervisor lo reinicie (§15.4, 001 T025 (b)). Todavía
// no hay Run: los comandos de un Run (Pause, Resume, Cancel, EmergencyStop, Ack) se registran y se ignoran hasta 007.
import type { Logger } from '@application/ports/Logger';
import type { JsonMessageChannel } from '@infrastructure/system/FramedJsonChannel';

import { startHeartbeat, type Heartbeat, type RepeatingTimer } from './heartbeat';
import { PROTOCOL_VERSION, type EngineCommand, type EngineEvent } from './protocol';

/** Lo que el ciclo de vida usa, armado por el composition root. */
export interface EngineParts {
  readonly channel: JsonMessageChannel<EngineCommand, EngineEvent>;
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

/**
 * Corre el ciclo de `engine` hasta `Shutdown`, el cierre de su stdin, una trama rota o la cancelación de `signal`.
 *
 * Porqué: el latido corre en paralelo a la escucha y se frena al salir de ella, para no dejar un temporizador vivo. Un
 * canal roto es fatal: avisa con un `FatalError` de código fijo y termina con código 1 (§15.4, 001 T025 (b)).
 *
 * Contrato: los comandos de un Run (`Pause`, `Resume`, `Cancel`, `EmergencyStop`, `Ack`) todavía no existen. Si llegan,
 * se registran como advertencia y se ignoran hasta 007.
 *
 * Errores: una falla del canal no lanza: devuelve `channel-failed`. La cancelación de `signal` no es una falla: devuelve
 * `input-closed` si no hubo `Shutdown`. El envío del `FatalError` no se confirma: si `core` ya no lee, no hay a quién
 * avisar.
 *
 * Efectos: E/S sobre stdin, stdout y stderr; un temporizador mientras dura el ciclo. Memoria O(1): no acumula mensajes.
 * Idempotencia: no; es un ciclo por proceso.
 *
 * @param parts - Canal, temporizador, generador de ids y logger del composition root.
 * @param signal - Cancela la escucha.
 * @returns Cómo terminó: `shutdown`, `input-closed` o `channel-failed`.
 */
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

/**
 * Arranca el latido y lo frena cuando el destino de `core` se cierra.
 *
 * Porqué: sin destino no tiene sentido latir. El cierre de stdin, que termina la escucha, es el que cierra el ciclo.
 * Si `core` no lee, cada latido nuevo cancela el anterior que sigue esperando `drain`, así queda a lo sumo uno en espera.
 *
 * Efectos: crea un temporizador repetitivo a través de `parts.timer` y envía tramas (E/S). Complejidad: O(1) tiempo y
 * memoria por latido.
 *
 * @param parts - Canal, temporizador, generador de ids y logger.
 * @param signal - Corta los envíos pendientes cuando el ciclo termina.
 * @returns El latido en marcha; `stop` lo frena.
 */
function beatUntilClosed(parts: EngineParts, signal: AbortSignal): Heartbeat {
  const state: { heartbeat?: Heartbeat; closed: boolean; stale?: AbortController } = { closed: false };
  /**
   * Envía un `Heartbeat`. Si el destino ya no existe, deja de latir; cualquier otra falla no lo frena.
   *
   * Porqué: un `FRAME_SINK_CLOSED` es definitivo, pero otro error (por ejemplo, la señal cancelada) no lo es. Antes de
   * enviar, cancela el latido anterior si todavía espera `drain`: el latido que sigue reemplaza al que no salió.
   *
   * Errores: no devuelve nada ni lanza; el resultado del envío solo cambia el estado de parada.
   * Efectos: E/S. Complejidad: O(1) tiempo y memoria. No reintenta: un latido que no sale se reemplaza por el siguiente.
   */
  const beat = async (): Promise<void> => {
    if (state.closed) return;
    // Si `core` no lee, el latido anterior sigue esperando `drain`: se cancela (no escribe nada) y lo reemplaza este.
    // Así queda a lo sumo un latido en espera, en vez de una trama más por período.
    state.stale?.abort();
    const current = new AbortController();
    state.stale = current;
    const sent = await parts.channel.send(heartbeatEvent(parts.nextMessageId()), AbortSignal.any([signal, current.signal]));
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

/**
 * Arma el evento `Heartbeat`: sin payload, con la versión del protocolo.
 *
 * @param messageId - Id del mensaje, un UUID v7 generado por quien llama.
 * @returns El evento listo para enviar.
 */
function heartbeatEvent(messageId: string): EngineEvent {
  return { protocolVersion: PROTOCOL_VERSION, messageId, type: 'Heartbeat', payload: {} };
}

/**
 * Arma el evento `FatalError` con un código fijo.
 *
 * Porqué: el código es un identificador estable en mayúsculas, nunca un texto libre que pueda citar datos del canal.
 *
 * @param messageId - Id del mensaje, un UUID v7 generado por quien llama.
 * @param code - Código de la falla, por ejemplo `FRAME_BAD_MAGIC`.
 * @returns El evento listo para enviar.
 */
function fatalErrorEvent(messageId: string, code: string): EngineEvent {
  return { protocolVersion: PROTOCOL_VERSION, messageId, type: 'FatalError', payload: { code } };
}
