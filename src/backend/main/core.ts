// Ciclo de vida de `core` (012 T002 y T003, FR-001, FR-005): lanza `engine`, atiende los pedidos IPC que reenvía el
// shell por el canal enmarcado de stdin/stdout y, con `Shutdown` del shell o el cierre de stdin, cierra `engine` en
// orden (`Shutdown` y fin de su stdin) antes de terminar. Un canal del shell roto es fatal: termina con código 1. La
// espera del final de `engine` tiene tope (012 FR-008, T005): pasado el plazo se lo mata con SIGKILL. Los reinicios
// y los latidos vencidos son de 001 T025 (b).
import type { Logger } from '@application/ports/Logger';
import { PROTOCOL_VERSION, type EngineCommand, type EngineEvent } from '@engine-host/protocol';
import type { ChildExit } from '@infrastructure/system/ChildProcessLauncher';
import type { ListenStep, JsonMessageChannel } from '@infrastructure/system/FramedJsonChannel';
import { ABORTED, raceAbort } from '@lib/abort';
import type { IpcResult } from '@shared/contracts/ipc';

import type { IpcRouter } from './ipc/router';
import { ipcFailure } from './ipc/safeHandler';
import { RequestSlots } from './request-slots';
import { SHELL_PROTOCOL_VERSION, type CoreResponse, type ShellCommand } from './shell-protocol';

/**
 * Pedidos del shell que `core` atiende a la vez. Un pedido que excede este tope recibe `IPC_INTERNAL`.
 *
 * Porqué: acota la memoria a este número de pedidos y respuestas en tránsito, sin importar cuántos mande el shell.
 */
const MAX_REQUESTS_IN_FLIGHT = 8;
/**
 * Rechazos que `core` puede tener esperando que el shell lea. Pasado este tope, el pedido se descarta sin respuesta.
 *
 * Porqué: 64 respuestas de unos 200 B son unos 13 KiB, por debajo del `highWaterMark` de 16 KiB de stdout. Así los
 * rechazos caben en el búfer sin que `core` espere `drain`.
 */
const MAX_PENDING_REJECTIONS = 64;
/**
 * Envíos al shell que pueden esperar `drain` a la vez: cada pedido en curso y cada rechazo pendiente (8 + 64 = 72).
 *
 * Porqué: `main/composition-root.ts` lo usa para subir el tope de listeners de stdout, así ningún envío pendiente
 * dispara el aviso de posible fuga de Node.
 */
export const MAX_PENDING_SHELL_SENDS = MAX_REQUESTS_IN_FLIGHT + MAX_PENDING_REJECTIONS;
/**
 * Plazo para que `engine` termine solo tras `Shutdown` y el cierre de su stdin. Pasado, se lo mata con SIGKILL.
 *
 * Porqué: FR-008 da 2 s desde el cierre de stdin de `core`; `index.ts` usa 1 s para vaciar stdout. 500 ms más 200 ms de
 * espera tras la señal dejan 300 ms de margen, que hacen falta con pocos núcleos. Un `engine` sano termina en unos 25 ms (ADR-0008).
 */
const ENGINE_STOP_GRACE_MS = 500;
/** Espera del final de `engine` después de SIGKILL; la señal no se puede ignorar, así que alcanza de sobra. */
const ENGINE_KILL_WAIT_MS = 200;
// Lo que recibe un pedido que excede el tope: el genérico de la lista cerrada, sin código propio en el contrato IPC.
const OVER_LIMIT = ipcFailure('IPC_INTERNAL');

/** Pedido del shell ya validado por el protocolo: canal, payload sin validar y `messageId` para la respuesta. */
type ShellRequest = Extract<ShellCommand, { readonly type: 'Request' }>;

// Pedidos en curso y rechazos esperando envío, con la señal que los cancela al cerrar. `dropping` evita un aviso por
// pedido mientras el shell no lee.
interface Admission {
  readonly answers: RequestSlots;
  readonly rejections: RequestSlots;
  readonly signal: AbortSignal;
  dropping: boolean;
}

/** `engine` en marcha visto desde `core`: su canal, el cierre de su stdin y su final. */
export interface EngineLink {
  readonly channel: JsonMessageChannel<EngineEvent, EngineCommand>;
  readonly exited: Promise<ChildExit>;
  /** Cierra la entrada de `engine` (su stdin). Así `engine` sabe que no llegan más comandos. */
  closeInput(): void;
  /** Mata a `engine` con SIGKILL. Solo se usa si no terminó dentro de `ENGINE_STOP_GRACE_MS`. */
  kill(): void;
}

/** Cómo terminó `engine` al cerrar `core`: solo, matado por vencer el plazo, o sin haber arrancado. */
export type EngineStop = 'exited' | 'killed' | 'spawn-failed';

/** Lo que usa el ciclo de vida, armado por el composition root. */
export interface CoreParts {
  readonly shell: JsonMessageChannel<ShellCommand, CoreResponse>;
  /** Lanza `engine` y devuelve su enlace. Se llama una sola vez, al arrancar `runCore`. */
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

/**
 * Corre `core` hasta un `Shutdown` del shell, el cierre de su stdin o un canal roto. Cierra `engine` al salir.
 *
 * Contrato: cada `Request` del shell se atiende con el router y su resultado vuelve como `Response`, con el `requestId`
 * igual al `messageId` del pedido. Hay hasta 8 pedidos en curso (`MAX_REQUESTS_IN_FLIGHT`). El que excede ese tope
 * recibe `IPC_INTERNAL` (hasta 64 rechazos pendientes de envío). Si el shell no lee y esos 64 también quedan
 * pendientes, el pedido se descarta sin respuesta. Por eso el shell necesita un tope de espera por pedido. `core`
 * nunca deja de leer el canal, así ve el `Shutdown` y el cierre de stdin aunque haya tareas trabadas.
 *
 * Al cerrar, `core` cierra `engine` primero. Los pedidos que terminan mientras `engine` cierra se contestan; los que
 * siguen después se cancelan sin respuesta.
 *
 * Errores: no lanza por una falla de canal; devuelve `channel-failed` si el canal del shell se rompió. Una falla del
 * canal de `engine` solo se registra y no cambia el resultado. Si la respuesta no se puede enviar (destino cerrado), no
 * se reporta: el ciclo sigue hasta el cierre de stdin.
 *
 * Efectos: lanza `engine`; escribe respuestas en el shell (E/S). Memoria acotada: como mucho 72 envíos pendientes
 * (8 pedidos y 64 rechazos), sin importar cuántos mensajes lleguen. Complejidad: O(1) por mensaje. Idempotencia: no; es
 * un ciclo por proceso. No reinicia `engine`: eso es de 001 T025 (b).
 *
 * @param parts - Canal del shell, lanzador de `engine`, router, generador de ids y logger.
 * @param signal - Cancela la escucha del shell.
 * @returns Cómo terminó: `shutdown`, `input-closed` o `channel-failed`.
 */
export async function runCore(parts: CoreParts, signal: AbortSignal): Promise<CoreExit> {
  const engine = parts.startEngine();
  // Corta la escucha de `engine` cuando `core` termina.
  const work = new AbortController();
  // Corta los pedidos del shell que sigan en curso al cerrar.
  const requests = new AbortController();
  /**
   * Registra la falla de una tarea de pedido sin su error, que podría traer datos del pedido.
   *
   * Porqué: el mensaje de error de un handler puede citar el contenido recibido. Solo queda el texto fijo del log.
   *
   * Efectos: escribe una línea `error` en el log de `core`.
   *
   * @returns `undefined`.
   */
  const onFailure = (): void => {
    parts.logger.error('request task failed');
  };
  const admission: Admission = {
    answers: new RequestSlots(MAX_REQUESTS_IN_FLIGHT, onFailure),
    rejections: new RequestSlots(MAX_PENDING_REJECTIONS, onFailure),
    signal: requests.signal,
    dropping: false,
  };
  const engineEvents = engine.channel.listen((event) => onEngineEvent(parts.logger, event), work.signal);
  const state = { shutdown: false };
  const result = await parts.shell.listen((command): ListenStep => {
    if (command.type === 'Shutdown') {
      state.shutdown = true;
      return 'stop';
    }
    admit(parts, admission, command);
    return 'continue';
  }, signal);
  // Los pedidos que terminen mientras `engine` cierra se contestan; los que sigan después se cancelan sin respuesta.
  const stopped = await stopEngine(parts, engine, work.signal);
  if (stopped === 'killed') parts.logger.warn('engine did not stop in time: killed');
  requests.abort();
  await Promise.all([admission.answers.settled(), admission.rejections.settled()]);
  work.abort();
  const engineResult = await engineEvents;
  if (!engineResult.ok && engineResult.error.code !== 'FRAME_ABORTED') parts.logger.error('engine channel failed');
  if (!result.ok && result.error.code !== 'FRAME_ABORTED') {
    parts.logger.error('shell channel failed');
    return 'channel-failed';
  }
  return state.shutdown ? 'shutdown' : 'input-closed';
}

/**
 * Admite un `Request` del shell: lo atiende si hay cupo, o contesta `IPC_INTERNAL` si no lo hay.
 *
 * Porqué: `core` no frena la lectura del shell con una cola. Con los 8 cupos llenos, responde el error genérico. Con
 * los rechazos también llenos, el shell no está leyendo: descarta el pedido sin respuesta.
 *
 * Errores: no lanza ni devuelve nada. El resultado del envío del rechazo no se mira: si el destino está cerrado, el
 * ciclo termina por el cierre de stdin.
 *
 * Efectos: arranca una tarea (`answer`) o un envío de rechazo. Escribe un aviso `warn` al empezar cada racha de
 * descartes, no por cada pedido. Complejidad: O(1) tiempo y memoria.
 *
 * @param parts - Canal del shell, router, generador de ids y logger.
 * @param admission - Cupos de respuestas y rechazos, con la señal que los cancela al cerrar.
 * @param command - Pedido del shell ya validado.
 */
function admit(parts: CoreParts, admission: Admission, command: ShellRequest): void {
  if (admission.answers.tryAdmit(() => answer(parts, command, admission.signal))) return;
  const replied = admission.rejections.tryAdmit(async () => {
    await parts.shell.send(response(parts.nextMessageId(), command.messageId, OVER_LIMIT), admission.signal);
  });
  // Con los rechazos también llenos el shell no está leyendo: la respuesta no le llegaría y el pedido no hizo nada.
  if (!replied && !admission.dropping) parts.logger.warn('shell is not reading replies: requests dropped');
  admission.dropping = !replied;
}

/**
 * Atiende un pedido con el router y envía su `Response` al shell.
 *
 * Contrato: si la señal se cancela antes de que el router responda, no envía nada. Un pedido cancelado queda sin
 * respuesta. `core` no depende de que el handler atienda la señal: deja de esperarlo al cancelarse.
 *
 * Errores: no lanza. Una falla del envío no se reporta (ver `admit`).
 *
 * Efectos: E/S sobre el canal del shell, a través del router. Complejidad: O(1) tiempo y memoria, más lo que cueste el
 * handler del canal.
 *
 * @param parts - Router, canal del shell, generador de ids.
 * @param command - Pedido del shell ya validado.
 * @param signal - Cancela el pedido; se corta al cerrar `core`.
 */
async function answer(parts: CoreParts, command: ShellRequest, signal: AbortSignal): Promise<void> {
  const { channel, request } = command.payload;
  // `core` no depende de que el handler atienda la señal: al cancelarse, deja de esperarlo.
  const outcome = await raceAbort(parts.router.dispatch(channel, request, signal), signal);
  if (outcome === ABORTED) return;
  // Con la señal ya cancelada el envío no escribe nada (`FRAME_ABORTED`): un pedido cancelado queda sin respuesta.
  await parts.shell.send(response(parts.nextMessageId(), command.messageId, outcome), signal);
}

/**
 * Consume un evento de `engine` sin responder. Hoy solo registra un `FatalError`.
 *
 * Porqué: leer el evento alcanza para que la tubería de `engine` no se llene. El latido lo consumirá el supervisor de
 * 001 T025 (b), que todavía no existe. El mensaje del log no incluye el código del `FatalError`.
 *
 * Efectos: escribe en el log (stderr). Complejidad: O(1) tiempo y memoria.
 *
 * @param logger - Logger de `core`.
 * @param event - Evento de `engine` ya validado por el protocolo.
 * @returns Siempre `continue`: `core` sigue leyendo a `engine` hasta que termina.
 */
function onEngineEvent(logger: Logger, event: EngineEvent): ListenStep {
  // El latido lo consume el supervisor de 001 T025 (b); hoy alcanza con leerlo para que la tubería no se llene.
  if (event.type === 'FatalError') logger.error('engine reported a fatal error');
  return 'continue';
}

/**
 * Pide a `engine` que termine: envía `Shutdown`, cierra su stdin y espera a que el proceso salga, con plazo.
 *
 * Porqué: el orden importa. `Shutdown` va primero para que `engine` cierre lo que tenga en curso. El cierre de stdin
 * es el respaldo. Si `engine` ya murió, el envío falla con el destino cerrado y el cierre sigue igual. Un `engine` con
 * el bucle bloqueado no lee ni el `Shutdown` ni el cierre: pasado `ENGINE_STOP_GRACE_MS` se lo mata (FR-008).
 *
 * Errores: no lanza por un envío fallido. Si el proceso nunca arrancó, lo registra (`spawnFailed`).
 *
 * Efectos: E/S sobre el canal de `engine`; espera el fin del proceso hijo y, si vence el plazo, le envía SIGKILL.
 * Complejidad: O(1) tiempo y memoria.
 *
 * @param parts - Generador de ids y logger.
 * @param engine - Enlace con `engine` en marcha.
 * @param signal - Cancela el envío de `Shutdown`.
 * @returns `exited` si terminó sola (también si salió sin señal justo al vencer el plazo: el kill no tuvo efecto);
 * `killed` si murió por una señal o no terminó dentro de `ENGINE_KILL_WAIT_MS` tras el SIGKILL; `spawn-failed` si nunca
 * arrancó, aunque el error llegue después del plazo.
 */
async function stopEngine(parts: CoreParts, engine: EngineLink, signal: AbortSignal): Promise<EngineStop> {
  const shutdown: EngineCommand = {
    protocolVersion: PROTOCOL_VERSION,
    messageId: parts.nextMessageId(),
    type: 'Shutdown',
    payload: {},
  };
  // Un solo plazo para todo: si `engine` no lee, hasta el envío del `Shutdown` puede quedar esperando `drain`.
  const grace = AbortSignal.any([signal, AbortSignal.timeout(ENGINE_STOP_GRACE_MS)]);
  // Si `engine` ya murió, el envío falla con el destino cerrado y el cierre sigue igual.
  await engine.channel.send(shutdown, grace);
  engine.closeInput();
  let exit = await raceAbort(engine.exited, grace);
  const killed = exit === ABORTED;
  if (killed) {
    engine.kill();
    // SIGKILL no se puede ignorar: el final llega enseguida. El tope solo evita colgarse si el SO tarda en recogerlo.
    exit = await raceAbort(engine.exited, AbortSignal.timeout(ENGINE_KILL_WAIT_MS));
  }
  // Sin final recogido dentro del tope, el kill se envió y es lo único que se sabe.
  if (exit === ABORTED) return 'killed';
  // Un error de arranque que llega después del plazo sigue siendo eso: no hubo proceso que matar.
  if (exit.kind === 'spawnFailed') {
    parts.logger.error('engine did not start');
    return 'spawn-failed';
  }
  // Se informa cómo terminó de verdad: si salió solo justo al vencer el plazo (sin señal), el kill no tuvo efecto.
  return killed && exit.signal !== null ? 'killed' : 'exited';
}

/**
 * Arma la `Response` que `core` devuelve al shell para un `Request`.
 *
 * Porqué: `requestId` es el `messageId` del pedido. El shell correlaciona las respuestas por ese id.
 *
 * Efectos: ninguno. Complejidad: O(1) tiempo y memoria.
 *
 * @param messageId - Id del mensaje de respuesta, un UUID v7.
 * @param requestId - `messageId` del `Request` que se contesta.
 * @param result - Resultado del router, en la forma del contrato IPC.
 * @returns El mensaje listo para enviar.
 */
function response(messageId: string, requestId: string, result: IpcResult<unknown>): CoreResponse {
  return { protocolVersion: SHELL_PROTOCOL_VERSION, messageId, type: 'Response', payload: { requestId, result } };
}
