// Lectura de tramas desde una fuente asincrónica (012 FR-005): cada carga completa va al consumidor, y se espera su
// respuesta antes de pedir más bytes, así un consumidor lento frena a la fuente (contrapresión) en vez de acumular.
import { ABORTED, raceAbort } from '@lib/abort';

import { FrameDecoder } from './decoder';
import type { FrameFormat, FrameResult, FramingError } from './format';

/** La lectura se cortó porque se canceló su señal. */
export interface FrameReadAborted {
  readonly code: 'FRAME_ABORTED';
}

/**
 * Quien recibe las cargas. `onFrame` devuelve `ok` para seguir o `err` para cortar la lectura con ese error.
 *
 * @typeParam E - Error propio del consumidor.
 */
export interface FrameConsumer<E> {
  readonly onFrame: (payload: Uint8Array) => FrameResult<void, E> | Promise<FrameResult<void, E>>;
  readonly signal: AbortSignal;
}

export async function readFrames<E>(
  source: AsyncIterable<Uint8Array>,
  format: FrameFormat,
  consumer: FrameConsumer<E>,
): Promise<FrameResult<void, FramingError | FrameReadAborted | E>> {
  const decoder = new FrameDecoder(format);
  const iterator = source[Symbol.asyncIterator]();
  try {
    for (;;) {
      const step = await raceAbort(iterator.next(), consumer.signal);
      if (step === ABORTED) return { ok: false, error: { code: 'FRAME_ABORTED' } };
      if (step.done === true) return decoder.finish();
      decoder.push(step.value);
      const drained = await deliver(decoder, consumer);
      if (!drained.ok) return drained;
    }
  } finally {
    release(iterator);
  }
}

async function deliver<E>(
  decoder: FrameDecoder,
  consumer: FrameConsumer<E>,
): Promise<FrameResult<void, FramingError | FrameReadAborted | E>> {
  for (;;) {
    const frame = decoder.next();
    if (!frame.ok) return frame;
    if (frame.value === undefined) return { ok: true, value: undefined };
    const handled = await consumer.onFrame(frame.value);
    if (!handled.ok) return handled;
    if (consumer.signal.aborted) return { ok: false, error: { code: 'FRAME_ABORTED' } };
  }
}

function release(iterator: AsyncIterator<Uint8Array>): void {
  // No se espera: si hay un `next` pendiente, un generador encola el `return` detrás de él y la espera no terminaría.
  // En un `Readable` de Node, `return` destruye el flujo y suelta el descriptor.
  const closing = iterator.return?.();
  if (closing !== undefined) void closing.catch(() => undefined);
}
