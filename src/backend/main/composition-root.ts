// Composition root de `core` (001 T015 (a), 012 T002): DI manual de lo que usa el punto de entrada (reloj, ids de
// mensaje, logger a stderr, router IPC con `app:getInfo`, canal enmarcado con el shell y lanzamiento de `engine`). Sin
// registro de plugins: lo suma 001 T015 (b) con 004 T002. `engine` corre con el mismo Node que `core`, con solo el
// `--import` de su `execArgv`, por tuberías estándar y con el entorno de la lista blanca, nunca el de `core` (FR-006).
import { randomFillSync } from 'node:crypto';
import { setMaxListeners } from 'node:events';
import type { Readable, Writable } from 'node:stream';

import type { Logger } from '@application/ports/Logger';
import {
  decodeEngineEvent,
  FRAME_MAGIC,
  MAX_FRAME_PAYLOAD_BYTES,
  type EngineCommand,
  type EngineEvent,
} from '@engine-host/protocol';
import { StderrLogger } from '@infrastructure/logging/StderrLogger';
import { launchChild, minimalEnv } from '@infrastructure/system/ChildProcessLauncher';
import { FramedJsonChannel } from '@infrastructure/system/FramedJsonChannel';
import { SystemClock } from '@infrastructure/system/SystemClock';
import { FrameFormat } from '@lib/framing';
import { createUuidV7Generator } from '@lib/uuid';
import type { Result } from '@shared/result';

import { parseCoreArgs, type CoreArgs } from './core-args';
import { CORE_EXIT_CODES, MAX_PENDING_SHELL_SENDS, runCore, type CoreParts, type EngineLink } from './core';
import { buildAppInfo, createAppInfoHandler, type HostSystem } from './ipc/controllers/app-info';
import { createIpcRouter } from './ipc/router';
import { engineNodeOptions } from './engine-node-options';
import { decodeShellCommand, type CoreReply, type ShellCommand } from './shell-protocol';

// Lista blanca del entorno de `engine` (FR-006): solo lo que Node necesita para arrancar y ubicar la carpeta temporal en
// Linux y Windows. Ni NODE_OPTIONS ni nada del shell. 012 T006 suma la prueba de canarios.
export const ENGINE_ENV_ALLOWLIST: readonly string[] = ['SYSTEMROOT', 'TEMP', 'TMP', 'TMPDIR'];

// Listeners que Node admite por defecto en un emisor antes de avisar de una posible fuga.
const DEFAULT_LISTENER_MARGIN = 10;

/** Código de salida si `core` no puede arrancar (argumentos inválidos o SO no soportado). */
export const CORE_STARTUP_FAILED = 2;

/** Lo que `core` toma de su proceso. `stdout` es el stdout real del protocolo, ya tomado por la guarda. */
export interface CoreProcess {
  readonly argv: readonly string[];
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly execPath: string;
  readonly execArgv: readonly string[];
  /** PID de `core`: `engine` lo recibe para vigilar que su padre siga siendo este proceso (012 FR-008). */
  readonly pid: number;
  readonly stdin: Readable;
  readonly stdout: Writable;
  readonly stderr: Writable;
  readonly host: HostSystem;
}

/**
 * Arranca `core`: arma sus partes desde el proceso y corre el ciclo de vida hasta su final.
 *
 * Porqué: un arranque inválido (argumentos mal formados o SO no soportado) termina con código 2 antes de abrir el
 * canal del shell. El shell lo ve como un fallo de arranque, no como un canal roto.
 *
 * Errores: no lanza por argumentos inválidos. Devuelve `CORE_STARTUP_FAILED` (2) y registra `core startup rejected`, sin
 * citar lo recibido.
 *
 * Efectos: agrega un listener de error a stderr antes de escribir nada, así un EPIPE no tira el proceso: se pierde el
 * diagnóstico, no el canal. Lanza `engine` (a través de `runCore`) y hace E/S sobre el shell y stderr. Idempotencia:
 * no; un proceso, una corrida. Complejidad: O(1) tiempo y memoria para el arranque.
 *
 * @param proc - Lo que `core` toma de su proceso: argumentos, entorno, tuberías y datos del SO.
 * @param signal - Cancela el ciclo de vida.
 * @returns Código de salida: 0, 1 o `CORE_STARTUP_FAILED`.
 */
export async function startCore(proc: CoreProcess, signal: AbortSignal): Promise<number> {
  const clock = new SystemClock();
  // EPIPE si el shell deja de leer stderr: se pierde el diagnóstico, no el proceso. Antes del primer aviso.
  proc.stderr.on('error', () => undefined);
  const logger = new StderrLogger({
    process: 'core',
    clock,
    /**
     * Escribe una línea de log en stderr; nunca en stdout.
     *
     * Porqué: stdout es solo del protocolo. Un log ahí rompe la marca de trama del otro lado.
     *
     * @param line - Línea de log ya formateada.
     */
    write: (line) => {
      proc.stderr.write(line);
    },
  });
  const parts = createCoreParts(proc, logger, () => clock.now());
  if (!parts.ok) {
    logger.error('core startup rejected');
    return CORE_STARTUP_FAILED;
  }
  return CORE_EXIT_CODES[await runCore(parts.value, signal)];
}

/**
 * Valida los argumentos y arma las partes de `core`: canal del shell, router con `app:getInfo`, ids y lanzador de `engine`.
 *
 * Porqué: todo lo que puede fallar al armarse falla acá, antes de tocar la tubería del shell.
 *
 * Errores: `CORE_INVALID_ARGS` si `parseCoreArgs` rechaza los argumentos; `CORE_UNSUPPORTED_PLATFORM` si `buildAppInfo`
 * no reconoce el SO.
 *
 * Efectos: agrega un listener de error a `stdout` (un EPIPE del shell no tira el proceso; el cierre lo informa el fin de
 * stdin) y sube el tope de listeners de `stdout` a `MAX_PENDING_SHELL_SENDS` más 10, el margen que Node da por defecto.
 * Complejidad: O(1) tiempo y memoria.
 *
 * @param proc - Lo que `core` toma de su proceso.
 * @param logger - Logger de `core`.
 * @param now - Reloj en milisegundos, para los ids de mensaje.
 * @returns Las partes listas, o `err` con el código.
 */
function createCoreParts(
  proc: CoreProcess,
  logger: Logger,
  now: () => number,
): Result<CoreParts, { readonly code: string }> {
  const args = parseCoreArgs(proc.argv);
  if (!args.ok) return args;
  const info = buildAppInfo(args.value, proc.host);
  if (!info.ok) return info;
  const format = new FrameFormat(FRAME_MAGIC, MAX_FRAME_PAYLOAD_BYTES);
  // EPIPE si el shell cierra la tubería: sin listener tiraría el proceso; el cierre lo informa el fin de stdin.
  proc.stdout.on('error', () => undefined);
  // Cada envío que espera `drain` escucha `drain`, `close` y `error`: el tope es el de envíos pendientes, más el margen
  // de 10 que Node da por defecto para los listeners propios del stream.
  setMaxListeners(MAX_PENDING_SHELL_SENDS + DEFAULT_LISTENER_MARGIN, proc.stdout);
  const shell = new FramedJsonChannel<ShellCommand, CoreReply>({
    input: proc.stdin,
    output: proc.stdout,
    format,
    decode: decodeShellCommand,
  });
  const router = createIpcRouter({ 'app:getInfo': createAppInfoHandler(info.value) }, logger);
  const nextMessageId = createUuidV7Generator({
    now,
    /**
     * Llena `target` con bytes del generador criptográfico del sistema (base de los ids v7).
     *
     * @param target - Búfer que se llena en el lugar con bytes aleatorios.
     */
    fillRandom: (target) => {
      randomFillSync(target);
    },
  });
  /**
   * Lanza `engine` con los argumentos ya validados.
   *
   * @returns El enlace con `engine` en marcha.
   */
  const startEngine = (): EngineLink => launchEngine(proc, args.value, format);
  return { ok: true, value: { shell, startEngine, router, nextMessageId, logger } };
}

/**
 * Lanza `engine` con el mismo ejecutable de Node que `core`, por tuberías estándar. De `execArgv` pasa solo lo que
 * `engineNodeOptions` permite (hoy, `--import`), no las opciones de depuración ni de volcado.
 *
 * Porqué: el entorno del hijo sale de `minimalEnv` con la lista blanca: nunca hereda el de `core` ni `NODE_OPTIONS`
 * (012 FR-006). Su stderr va al de `core`, para que los diagnósticos salgan por un solo lugar.
 *
 * Errores: no lanza por un programa que no arranca; eso llega como `spawnFailed` en `exited` (ver `launchChild`).
 *
 * Efectos: crea un proceso (E/S y procesos) y un canal de eventos sobre sus tuberías. Complejidad: O(1) tiempo y memoria.
 *
 * @param proc - Ejecutable, opciones de Node, entorno y stderr del proceso padre.
 * @param args - Argumentos validados; `engineEntry` es la ruta del punto de entrada de `engine`.
 * @param format - Formato de trama, el mismo del canal del shell.
 * @returns Enlace con `engine`: su canal, su final y el cierre de su entrada.
 */
function launchEngine(proc: CoreProcess, args: CoreArgs, format: FrameFormat): EngineLink {
  const child = launchChild(
    {
      command: proc.execPath,
      args: [...engineNodeOptions(proc.execArgv), args.engineEntry, `--parent-pid=${String(proc.pid)}`],
      env: minimalEnv(proc.env, ENGINE_ENV_ALLOWLIST),
    },
    proc.stderr,
  );
  const channel = new FramedJsonChannel<EngineEvent, EngineCommand>({
    input: child.output,
    output: child.input,
    format,
    decode: decodeEngineEvent,
  });
  return {
    channel,
    exited: child.exited,
    /** Cierra la entrada de `engine`. Al cerrarse su stdin, `engine` termina su ciclo con `input-closed`. */
    closeInput: () => {
      child.input.end();
    },
    /**
     * Mata a `engine` con SIGKILL. Lo llama `stopEngine` solo si `engine` no terminó dentro del plazo de apagado.
     *
     * Porqué: un `engine` con el bucle bloqueado no lee `Shutdown` ni el cierre de stdin. SIGKILL es el último recurso
     * (012 FR-008). Efectos: envía una señal al proceso; no espera a que muera (eso lo informa `exited`). Complejidad:
     * O(1) tiempo y memoria.
     */
    kill: () => {
      child.kill();
    },
  };
}
