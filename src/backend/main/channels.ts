// Canales de `core` (012 T002, FR-005, FR-006): el canal enmarcado con el shell sobre stdin y stdout, y el lanzamiento
// de `engine` por tuberías estándar, con el mismo Node que `core`, solo el `--import` de su `execArgv` y el entorno de
// la lista blanca, nunca el de `core`. Los arma el composition root.
import { setMaxListeners } from 'node:events';
import type { Readable, Writable } from 'node:stream';

import { decodeEngineEvent, type EngineCommand, type EngineEvent } from '@engine-host/protocol';
import { launchChild, minimalEnv } from '@infrastructure/system/ChildProcessLauncher';
import { FramedJsonChannel } from '@infrastructure/system/FramedJsonChannel';
import type { FrameFormat } from '@lib/framing';

import type { CoreArgs } from './core-args';
import { MAX_PENDING_SHELL_SENDS, type EngineLink } from './core';
import { engineNodeOptions } from './engine-node-options';
import type { HostSystem } from './ipc/controllers/app-info';
import { decodeShellCommand, type CoreReply, type ShellCommand } from './shell-protocol';

// Lista blanca del entorno de `engine` (FR-006): solo lo que Node necesita para arrancar y ubicar la carpeta temporal en
// Linux y Windows. Ni NODE_OPTIONS ni nada del shell. 012 T006 suma la prueba de canarios.
export const ENGINE_ENV_ALLOWLIST: readonly string[] = ['SYSTEMROOT', 'TEMP', 'TMP', 'TMPDIR'];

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

// Listeners que Node admite por defecto en un emisor antes de avisar de una posible fuga.
const DEFAULT_LISTENER_MARGIN = 10;

/**
 * Arma el canal enmarcado con el shell sobre stdin y stdout.
 *
 * Efectos: agrega un listener de error a `stdout` (un EPIPE del shell no tira el proceso; el cierre lo informa el fin de
 * stdin) y sube el tope de listeners de `stdout` a `MAX_PENDING_SHELL_SENDS` más 10, el margen que Node da por defecto.
 *
 * @param proc - Tuberías del proceso.
 * @param format - Formato de trama.
 * @returns El canal del shell.
 */
export function createShellChannel(proc: CoreProcess, format: FrameFormat): FramedJsonChannel<ShellCommand, CoreReply> {
  // EPIPE si el shell cierra la tubería: sin listener tiraría el proceso; el cierre lo informa el fin de stdin.
  proc.stdout.on('error', () => undefined);
  // Cada envío que espera `drain` escucha `drain`, `close` y `error`: el tope es el de envíos pendientes, más el margen
  // de 10 que Node da por defecto para los listeners propios del stream.
  setMaxListeners(MAX_PENDING_SHELL_SENDS + DEFAULT_LISTENER_MARGIN, proc.stdout);
  return new FramedJsonChannel<ShellCommand, CoreReply>({
    input: proc.stdin,
    output: proc.stdout,
    format,
    decode: decodeShellCommand,
  });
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
export function launchEngine(proc: CoreProcess, args: CoreArgs, format: FrameFormat): EngineLink {
  const child = launchChild(
    {
      command: proc.execPath,
      args: [
        ...engineNodeOptions(proc.execArgv),
        args.engineEntry,
        `--parent-pid=${String(proc.pid)}`,
        `--logs-dir=${args.logsDir}`,
      ],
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
