// Composition root de `engine` (001 T015 (a), 012 T002 y T005): DI manual de lo que usa el punto de entrada (reloj, ids
// de mensaje, logs con pino y espejo en stderr (001 T046), canal enmarcado sobre stdin/stdout, temporizador del latido y vigía del padre en un
// `worker_thread`, FR-008). Sin registro de plugins: lo suma 001 T015 (b) con 004 T002.
import { randomFillSync } from 'node:crypto';
import type { Readable, Writable } from 'node:stream';

import { createProcessLogging } from '@infrastructure/logging/createProcessLogging';
import { nodeLogFileSystem } from '@infrastructure/logging/LogFileSystem';
import { StderrLogger } from '@infrastructure/logging/StderrLogger';
import { FramedJsonChannel } from '@infrastructure/system/FramedJsonChannel';
import { SystemClock } from '@infrastructure/system/SystemClock';
import { raceAbort } from '@lib/abort';
import { FrameFormat } from '@lib/framing';
import { createUuidV7Generator } from '@lib/uuid';

import type { ParentWatchdogLauncher } from '@infrastructure/system/ParentWatchdog';

import { parseEngineArgs } from './engine-args';
import { ENGINE_EXIT_CODES, runEngine, type EngineParts } from './engine';
import { systemRepeatingTimer } from './heartbeat';
import {
  decodeEngineCommand,
  FRAME_MAGIC,
  MAX_FRAME_PAYLOAD_BYTES,
  type EngineEvent,
  type EngineCommand,
} from './protocol';

/** Tuberías del proceso: stdin y el stdout real del protocolo, más stderr para diagnóstico. */
export interface EngineStdio {
  readonly input: Readable;
  readonly output: Writable;
  readonly diagnostics: Writable;
}

/**
 * Lo que `engine` toma de su proceso: argumentos, tuberías y el lanzador del vigía del padre.
 *
 * Porqué: el composition root no toca `process` directamente. Así las pruebas le pasan tuberías falsas y un vigía
 * simulado, y el arranque real queda en un solo lugar.
 */
export interface EngineProcess extends EngineStdio {
  readonly argv: readonly string[];
  readonly watchParent: ParentWatchdogLauncher;
}

/**
 * Código de salida si `engine` no puede arrancar: argumentos inválidos (falta, repetido o mal formado `--parent-pid`).
 *
 * Porqué: un número fijo y distinto de cero. El padre lo distingue de un cierre normal sin tener que leer el stderr.
 */
export const ENGINE_STARTUP_FAILED = 2;
/**
 * Código de salida si el vigía del padre se detuvo: `engine` no sigue sin vigilancia (012 FR-008).
 *
 * Porqué: si el vigía muere, nadie vigila que `core` siga vivo. Salir con este código evita que `engine` quede huérfano
 * y sin control.
 */
export const ENGINE_WATCHDOG_LOST = 1;

// Plazo para vaciar los logs al terminar: `core` espera el final de `engine` 500 ms (`ENGINE_STOP_GRACE_MS`).
const LOG_CLOSE_DEADLINE_MS = 100;
// Nivel mínimo del archivo de log; lo hace configurable el centro de configuración (006).
const LOG_LEVEL = 'info';

/** Partes de `engine` y el cierre de sus logs. */
export interface EngineHostParts extends EngineParts {
  /** Escribe lo pendiente y cierra los archivos de log. Nunca rechaza. */
  closeLogs(): Promise<void>;
}

/**
 * Arranca `engine`: valida los argumentos, lanza el vigía del padre y corre el ciclo hasta que termina.
 *
 * Porqué: el vigía se lanza antes de atender a `core`. Así, un bucle bloqueado más adelante ya queda cubierto por el
 * vigía, que corre en su propio hilo.
 *
 * Contrato: `signal` cancela el ciclo desde afuera (por ejemplo, un apagado de `core`). Si el vigía se detiene, el ciclo
 * se corta y la salida es `ENGINE_WATCHDOG_LOST`, aunque el ciclo haya terminado por otro motivo.
 *
 * Errores: no lanza. Argumentos inválidos devuelven `ENGINE_STARTUP_FAILED` sin tocar el canal ni el vigía. El mensaje
 * de error no cita el argumento recibido.
 *
 * Efectos: crea el canal enmarcado sobre `stdin`/`stdout`, un logger a stderr y un hilo del vigía (E/S y procesos).
 * Complejidad: O(1) tiempo y memoria; el ciclo lo cubre `runEngine`.
 *
 * @param proc - Argumentos, tuberías del proceso y el lanzador del vigía.
 * @param signal - Cancela el ciclo de `engine` desde afuera.
 * @returns Código de salida: `ENGINE_STARTUP_FAILED`, `ENGINE_WATCHDOG_LOST` o el código que devuelve `runEngine`.
 */
export async function startEngineHost(proc: EngineProcess, signal: AbortSignal): Promise<number> {
  const args = parseEngineArgs(proc.argv);
  const parts = createEngineParts(proc, args.ok ? args.value.logsDir : undefined);
  if (!args.ok) {
    parts.logger.error('engine startup rejected');
    return ENGINE_STARTUP_FAILED;
  }
  const lost = new AbortController();
  // Primero el vigía, antes de atender a `core`: un bucle bloqueado más adelante ya queda cubierto.
  proc.watchParent(args.value.parentPid, () => {
    parts.logger.error('engine parent watchdog stopped');
    lost.abort();
  });
  const exit = await runEngine(parts, AbortSignal.any([signal, lost.signal]));
  // Con el plazo vencido, lo que falta escribir se pierde: los logs no demoran el final de `engine`.
  await raceAbort(parts.closeLogs(), AbortSignal.timeout(LOG_CLOSE_DEADLINE_MS));
  return lost.signal.aborted ? ENGINE_WATCHDOG_LOST : ENGINE_EXIT_CODES[exit];
}

/**
 * Arma las partes de `engine` a partir de sus tuberías: canal enmarcado, logger, temporizador y generador de ids.
 *
 * Porqué: es el único lugar donde se eligen las implementaciones reales. Sin registro de plugins: eso llega con 001
 * T015 (b) y 004 T002.
 *
 * Efectos: agrega un listener de error a `output` y a `diagnostics` (un EPIPE de `core` no tira el proceso: se pierde el
 * dato, no el ciclo) y crea el reloj del sistema. No lee bytes del azar hasta que se genera un id. Complejidad: O(1).
 *
 * @param stdio - Tuberías del proceso: stdin, el stdout del protocolo y stderr.
 * @param logsDir - Carpeta de logs que pasó `core`; sin ella, `engine` registra solo en stderr.
 * @returns Las partes listas para `runEngine` y el cierre de los logs.
 */
export function createEngineParts(stdio: EngineStdio, logsDir?: string): EngineHostParts {
  const clock = new SystemClock();
  // Un EPIPE cuando `core` cierra la tubería llega como evento: sin listener tiraría el proceso. La escritura siguiente
  // ve el destino cerrado y el ciclo termina por el cierre de stdin.
  stdio.output.on('error', () => undefined);
  // Lo mismo con stderr: si `core` deja de leerlo (EPIPE), se pierde el diagnóstico, no el proceso.
  stdio.diagnostics.on('error', () => undefined);
  const channel = new FramedJsonChannel<EngineCommand, EngineEvent>({
    input: stdio.input,
    output: stdio.output,
    format: new FrameFormat(FRAME_MAGIC, MAX_FRAME_PAYLOAD_BYTES),
    decode: decodeEngineCommand,
  });
  const stderrLogger = new StderrLogger({
    process: 'engine',
    clock,
    /**
     * Escribe una línea de log en stderr; nunca en stdout.
     *
     * Porqué: stdout es solo del protocolo. Un log ahí rompe la marca de trama del otro lado.
     *
     * @param line - Línea de log ya formateada.
     */
    write: (line) => {
      stdio.diagnostics.write(line);
    },
  });
  const nextMessageId = createUuidV7Generator({
    /**
     * Devuelve la hora de pared del reloj del sistema, en milisegundos desde la época Unix.
     *
     * @returns Milisegundos enteros en UTC.
     */
    now: () => clock.now(),
    /**
     * Llena `target` con bytes del generador criptográfico del sistema (base de los ids v7).
     *
     * @param target - Búfer que se llena en el lugar con bytes aleatorios.
     */
    fillRandom: (target) => {
      randomFillSync(target);
    },
  });
  return { channel, timer: systemRepeatingTimer, nextMessageId, ...engineLogs(clock, stderrLogger, logsDir) };
}

/**
 * Arma el logger de `engine` y su cierre: solo stderr sin carpeta de logs, o archivos más el espejo en stderr con ella.
 *
 * @param clock - Reloj del sistema, para la hora de cada línea.
 * @param stderrLogger - Logger de stderr, que queda como espejo de `warn` y `error`.
 * @param logsDir - Carpeta de logs que pasó `core`, si pasó una.
 * @returns El logger y el cierre de sus archivos, que nunca rechaza.
 *
 * Efectos: ninguno hasta la primera línea; los archivos se abren al escribir.
 */
function engineLogs(
  clock: SystemClock,
  stderrLogger: StderrLogger,
  logsDir: string | undefined,
): Pick<EngineHostParts, 'logger' | 'closeLogs'> {
  if (logsDir === undefined) {
    return {
      logger: stderrLogger,
      /**
       * Sin carpeta de logs no hay archivo que cerrar.
       *
       * @returns Promesa ya cumplida; nunca rechaza.
       */
      closeLogs: () => Promise.resolve(),
    };
  }
  const logs = createProcessLogging(
    { fs: nodeLogFileSystem, clock, dir: logsDir, level: LOG_LEVEL, mirror: stderrLogger },
    'engine',
  );
  return {
    logger: logs.logger,
    /**
     * Escribe lo pendiente y cierra los archivos de log de `engine`.
     *
     * @returns Promesa que se cumple al cerrar; nunca rechaza.
     */
    closeLogs: () => logs.close(),
  };
}
