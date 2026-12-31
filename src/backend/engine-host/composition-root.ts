// Composition root de `engine` (001 T015 (a), 012 T002 y T005): DI manual de lo que usa el punto de entrada (reloj, ids
// de mensaje, logger a stderr, canal enmarcado sobre stdin/stdout, temporizador del latido y vigía del padre en un
// `worker_thread`, FR-008). Sin registro de plugins: lo suma 001 T015 (b) con 004 T002.
import { randomFillSync } from 'node:crypto';
import type { Readable, Writable } from 'node:stream';

import { StderrLogger } from '@infrastructure/logging/StderrLogger';
import { FramedJsonChannel } from '@infrastructure/system/FramedJsonChannel';
import { SystemClock } from '@infrastructure/system/SystemClock';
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

/** Lo que `engine` toma de su proceso: argumentos, tuberías y el lanzador del vigía del padre. */
export interface EngineProcess extends EngineStdio {
  readonly argv: readonly string[];
  readonly watchParent: ParentWatchdogLauncher;
}

/** Código de salida si `engine` no puede arrancar (argumentos inválidos). */
export const ENGINE_STARTUP_FAILED = 2;
/** Código de salida si el vigía del padre se detuvo: `engine` no sigue sin vigilancia (FR-008). */
export const ENGINE_WATCHDOG_LOST = 1;

export async function startEngineHost(proc: EngineProcess, signal: AbortSignal): Promise<number> {
  const parts = createEngineParts(proc);
  const args = parseEngineArgs(proc.argv);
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
 * @returns Las partes listas para `runEngine`.
 */
export function createEngineParts(stdio: EngineStdio): EngineParts {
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
  const logger = new StderrLogger({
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
  return { channel, timer: systemRepeatingTimer, nextMessageId, logger };
}
