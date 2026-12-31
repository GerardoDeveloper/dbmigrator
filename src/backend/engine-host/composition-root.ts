// Composition root de `engine` (001 T015 (a), 012 T002): DI manual de lo que usa el punto de entrada (reloj, ids de
// mensaje, logger a stderr, canal enmarcado sobre stdin/stdout y temporizador del latido). Sin registro de plugins:
// lo suma 001 T015 (b) con 004 T002.
import { randomFillSync } from 'node:crypto';
import type { Readable, Writable } from 'node:stream';

import { StderrLogger } from '@infrastructure/logging/StderrLogger';
import { FramedJsonChannel } from '@infrastructure/system/FramedJsonChannel';
import { SystemClock } from '@infrastructure/system/SystemClock';
import { FrameFormat } from '@lib/framing';
import { createUuidV7Generator } from '@lib/uuid';

import type { EngineParts } from './engine';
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

export function createEngineParts(stdio: EngineStdio): EngineParts {
  const clock = new SystemClock();
  // Un EPIPE cuando `core` cierra la tubería llega como evento: sin listener tiraría el proceso. La escritura siguiente
  // ve el destino cerrado y el ciclo termina por el cierre de stdin.
  stdio.output.on('error', () => undefined);
  const channel = new FramedJsonChannel<EngineCommand, EngineEvent>({
    input: stdio.input,
    output: stdio.output,
    format: new FrameFormat(FRAME_MAGIC, MAX_FRAME_PAYLOAD_BYTES),
    decode: decodeEngineCommand,
  });
  const logger = new StderrLogger({
    process: 'engine',
    clock,
    write: (line) => {
      stdio.diagnostics.write(line);
    },
  });
  const nextMessageId = createUuidV7Generator({
    now: () => clock.now(),
    fillRandom: (target) => {
      randomFillSync(target);
    },
  });
  return { channel, timer: systemRepeatingTimer, nextMessageId, logger };
}
