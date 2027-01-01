// Composition root de `core` (001 T015 (a) y T043, 012 T002): DI manual de lo que usa el punto de entrada. Orden fijo:
// argumentos → arranque de `lifecycle/startup.ts` (logs, carpeta de datos con su bloqueo, App DB tomada en exclusiva,
// vault, router) → `runCore` (lanza `engine` y recién entonces acepta pedidos) → cierre con la pila de deshacer en orden
// inverso (§26.6: `engine`, vault, App DB, bloqueo, logs). Si el arranque falla, se deshace lo hecho, el shell recibe un
// `StartupFailed` con el paso que falló (y la condición, si se sabe) y `core` sale con 2. Sin registro de plugins: lo
// suma 001 T015 (b) con 004 T002.
import { randomFillSync } from 'node:crypto';

import type { Clock } from '@application/ports/Clock';
import type { Logger } from '@application/ports/Logger';
import { FRAME_MAGIC, MAX_FRAME_PAYLOAD_BYTES } from '@engine-host/protocol';
import { StderrLogger } from '@infrastructure/logging/StderrLogger';
import type { FramedJsonChannel } from '@infrastructure/system/FramedJsonChannel';
import { SystemClock } from '@infrastructure/system/SystemClock';
import { FrameFormat } from '@lib/framing';
import { createUuidV7Generator } from '@lib/uuid';
import { err, ok, type Result } from '@shared/result';

import { createShellChannel, launchEngine, type CoreProcess } from './channels';
import { parseCoreArgs, type CoreArgs } from './core-args';
import { CORE_EXIT_CODES, runCore } from './core';
import { buildAppInfo, type AppInfo } from './ipc/controllers/app-info';
import { startServices, type CoreServices, type StartupStop } from './lifecycle/startup';
import { UndoStack, type UndoTrouble } from './lifecycle/undo-stack';
import { SHELL_PROTOCOL_VERSION, type CoreReply, type ShellCommand, type StartupFailure } from './shell-protocol';

export { ENGINE_ENV_ALLOWLIST, type CoreProcess } from './channels';

/** Código de salida si `core` no puede arrancar. Con el canal sano, antes llega un `StartupFailed`. */
export const CORE_STARTUP_FAILED = 2;
// Cuánto se espera que el shell lea el `StartupFailed`: si no lee, `core` sale igual.
const STARTUP_REPORT_DEADLINE_MS = 250;

/** Lo que `startCore` arma antes del arranque y usa hasta el final. */
interface CoreBase {
  readonly clock: Clock;
  readonly stderrLogger: Logger;
  readonly shell: FramedJsonChannel<ShellCommand, CoreReply>;
  readonly format: FrameFormat;
  readonly nextMessageId: () => string;
}

/**
 * Arranca `core`, atiende al shell hasta su final y cierra en orden.
 *
 * Contrato: los pedidos y el cierre que el shell mande durante el arranque esperan en la tubería y se leen recién con
 * todo listo: un pedido no llega a un router a medio armar y un `Shutdown` (o el cierre de stdin) temprano termina en
 * un cierre ordenado con 0. Si el arranque falla, el shell recibe un solo `StartupFailed` y `core` sale con 2 sin
 * lanzar `engine`.
 *
 * Errores: no lanza. Un error inesperado del arranque se informa como `internal`.
 *
 * Efectos: agrega un listener de error a stderr antes de escribir nada (un EPIPE no tira el proceso: se pierde el
 * diagnóstico, no el canal); los del arranque (`startServices`); lanza `engine` y hace E/S sobre el shell y stderr.
 * Idempotencia: no; un proceso, una corrida. Complejidad: la del arranque (ver `startServices`).
 *
 * @param proc - Lo que `core` toma de su proceso: argumentos, entorno, tuberías y datos del SO.
 * @param signal - Pide el cierre, igual que un `Shutdown` (lo dispara SIGTERM): antes de terminar el arranque lo corta
 * entre pasos y no se lanza `engine`; después, corta la escucha y cierra en orden.
 * @returns Código de salida: 0, 1 o `CORE_STARTUP_FAILED`.
 */
export async function startCore(proc: CoreProcess, signal: AbortSignal): Promise<number> {
  const base = createBase(proc);
  const validated = validate(proc);
  if (!validated.ok) {
    base.stderrLogger.error('core startup rejected');
    await reportStartupFailure(base, { code: validated.error });
    return CORE_STARTUP_FAILED;
  }
  const teardown = new UndoStack(reportUndoTrouble(base.stderrLogger));
  const started = safeStart(base, { ...validated.value, teardown, signal });
  if (!started.ok) {
    // El bloqueo se suelta antes de avisar: si el shell vuelve a lanzar `core` enseguida, la carpeta ya está libre.
    await teardown.unwind();
    if (started.error.kind === 'aborted') return CORE_EXIT_CODES.shutdown;
    await reportStartupFailure(base, started.error.failure);
    return CORE_STARTUP_FAILED;
  }
  // El cierre pudo llegar durante el arranque (por ejemplo SIGTERM): se cierra como con un `Shutdown`, sin `engine`.
  const exit = signal.aborted
    ? 'shutdown'
    : await serve({ proc, base, args: validated.value.args }, started.value, signal);
  await teardown.unwind();
  return CORE_EXIT_CODES[exit];
}

/** Lo que `serve` necesita del proceso y de las partes base. */
interface ServeParts {
  readonly proc: CoreProcess;
  readonly base: CoreBase;
  readonly args: CoreArgs;
}

/**
 * Atiende al shell con el arranque ya terminado: lanza `engine` y acepta pedidos hasta el final (ver `runCore`).
 *
 * @param parts - Proceso, partes base y argumentos validados.
 * @param services - Logger y router del arranque.
 * @param signal - Pide el cierre, igual que un `Shutdown`.
 * @returns Por qué terminó `runCore`; el cierre de lo arrancado lo hace quien llama.
 */
function serve(parts: ServeParts, services: CoreServices, signal: AbortSignal): ReturnType<typeof runCore> {
  const { proc, base, args } = parts;
  return runCore(
    {
      shell: base.shell,
      /**
       * Lanza `engine` recién con el arranque terminado: un arranque que falla nunca lo lanza.
       *
       * @returns El enlace con `engine` en marcha.
       */
      startEngine: () => launchEngine(proc, args, base.format),
      router: services.router,
      nextMessageId: base.nextMessageId,
      logger: services.logger,
    },
    signal,
  );
}

/**
 * Arma lo que no puede fallar: reloj, logger a stderr, formato de trama, canal del shell e ids de mensaje.
 *
 * @param proc - Tuberías del proceso.
 * @returns Las partes base.
 */
function createBase(proc: CoreProcess): CoreBase {
  const clock = new SystemClock();
  // EPIPE si el shell deja de leer stderr: se pierde el diagnóstico, no el proceso. Antes del primer aviso.
  proc.stderr.on('error', () => undefined);
  const stderrLogger = new StderrLogger({
    process: 'core',
    clock,
    /**
     * Escribe una línea de log en stderr; nunca en stdout, que es solo del protocolo.
     *
     * @param line - Línea de log ya formateada.
     */
    write: (line) => {
      proc.stderr.write(line);
    },
  });
  const format = new FrameFormat(FRAME_MAGIC, MAX_FRAME_PAYLOAD_BYTES);
  return { clock, stderrLogger, format, shell: createShellChannel(proc, format), nextMessageId: messageIds(clock) };
}

/**
 * Generador de ids de mensaje UUID v7 con el reloj del sistema y el generador criptográfico.
 *
 * @param clock - Reloj del sistema.
 * @returns Función que devuelve un id nuevo por llamada.
 */
function messageIds(clock: Clock): () => string {
  return createUuidV7Generator({
    /**
     * Hora de pared en milisegundos desde la época Unix.
     *
     * @returns Milisegundos enteros en UTC.
     */
    now: () => clock.now(),
    /**
     * Llena `target` con bytes aleatorios del SO.
     *
     * @param target - Búfer que se llena en el lugar.
     */
    fillRandom: (target) => {
      randomFillSync(target);
    },
  });
}

/**
 * Valida los argumentos y el SO antes de tocar el disco.
 *
 * @param proc - Argumentos y datos del SO.
 * @returns Argumentos y datos de la app, o `invalid_arguments` / `unsupported_platform`.
 */
function validate(
  proc: CoreProcess,
): Result<{ args: CoreArgs; info: AppInfo }, 'invalid_arguments' | 'unsupported_platform'> {
  const args = parseCoreArgs(proc.argv);
  if (!args.ok) return err('invalid_arguments');
  const info = buildAppInfo(args.value, proc.host);
  return info.ok ? ok({ args: args.value, info: info.value }) : err('unsupported_platform');
}

/** Lo que `safeStart` pasa al arranque además de las partes base. */
interface StartRequest {
  readonly args: CoreArgs;
  readonly info: AppInfo;
  readonly teardown: UndoStack;
  readonly signal: AbortSignal;
}

/**
 * Corre el arranque y convierte un error inesperado en `internal`, sin su mensaje (L-019).
 *
 * @param base - Reloj y logger a stderr.
 * @param request - Argumentos, datos de la app, pila de deshacer y señal.
 * @returns Lo de `startServices`, o `internal` si lanzó.
 */
function safeStart(base: CoreBase, request: StartRequest): Result<CoreServices, StartupStop> {
  try {
    const input = { args: request.args, info: request.info, clock: base.clock, stderrLogger: base.stderrLogger };
    return startServices(input, request.teardown, request.signal);
  } catch {
    base.stderrLogger.error('core startup failed unexpectedly');
    return err({ kind: 'failed', failure: { code: 'internal' } });
  }
}

/**
 * Manda al shell el `StartupFailed` (paso y condición), con plazo. Si el shell no lee o la tubería está cerrada, no se
 * reporta: el código de salida 2 dice lo mismo.
 *
 * @param base - Canal del shell e ids.
 * @param failure - Paso de la lista cerrada y condición, si se sabe.
 * @returns Promesa que se cumple al enviar o al vencer el plazo; nunca rechaza.
 */
async function reportStartupFailure(base: CoreBase, failure: StartupFailure): Promise<void> {
  const message: CoreReply = {
    protocolVersion: SHELL_PROTOCOL_VERSION,
    messageId: base.nextMessageId(),
    type: 'StartupFailed',
    payload: failure,
  };
  await base.shell.send(message, AbortSignal.timeout(STARTUP_REPORT_DEADLINE_MS));
}

/**
 * Aviso a stderr de un paso del cierre que falló o venció, con el nombre fijo del paso.
 *
 * @param logger - Logger a stderr: sigue vivo después de cerrar los archivos de log.
 * @returns La función que recibe la `UndoStack`.
 */
function reportUndoTrouble(logger: Logger): (phase: string, trouble: UndoTrouble) => void {
  return (phase, trouble) => {
    logger.warn(trouble === 'timed-out' ? 'core shutdown step timed out' : 'core shutdown step failed', { phase });
  };
}
