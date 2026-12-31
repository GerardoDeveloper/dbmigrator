// Escritura de tramas con contrapresión (012 FR-005): si el destino pide `drain`, la escritura siguiente espera a que
// se vacíe, así la memoria en tránsito queda acotada por el búfer del destino más una trama por escritor que espera.
import type { FrameFormat, FrameResult } from './format';

/** Códigos de una escritura que no se hizo. */
export type FrameWriteErrorCode = 'FRAME_TOO_LARGE' | 'FRAME_SINK_CLOSED' | 'FRAME_ABORTED';

/** Error de escritura: solo el código. */
export interface FrameWriteError {
  readonly code: FrameWriteErrorCode;
}

/** Eventos del destino que la escritura escucha mientras espera. */
export type FrameSinkEvent = 'drain' | 'close' | 'error';

/**
 * Destino de bytes con la forma mínima de un `Writable` de Node, para no atar el módulo a una clase concreta.
 */
export interface FrameSink {
  write(chunk: Uint8Array): boolean;
  readonly writable: boolean;
  readonly writableNeedDrain: boolean;
  once(event: FrameSinkEvent, listener: () => void): unknown;
  off(event: FrameSinkEvent, listener: () => void): unknown;
}

const WRITTEN: FrameResult<void, never> = { ok: true, value: undefined };
const EVENTS: readonly FrameSinkEvent[] = ['drain', 'close', 'error'];

export class FrameWriter {
  readonly #sink: FrameSink;
  readonly #format: FrameFormat;

  constructor(sink: FrameSink, format: FrameFormat) {
    this.#sink = sink;
    this.#format = format;
  }

  async write(payload: Uint8Array, signal: AbortSignal): Promise<FrameResult<void, FrameWriteError>> {
    const header = this.#format.header(payload.length);
    if (!header.ok) return { ok: false, error: { code: 'FRAME_TOO_LARGE' } };
    const ready = await whenWritable(this.#sink, signal);
    if (!ready.ok) return ready;
    // Cabecera y carga van en dos `write` seguidos, sin `await` en el medio: otra trama no puede meterse entre ellos.
    this.#sink.write(header.value);
    this.#sink.write(payload);
    return WRITTEN;
  }
}

async function whenWritable(sink: FrameSink, signal: AbortSignal): Promise<FrameResult<void, FrameWriteError>> {
  for (;;) {
    if (signal.aborted) return { ok: false, error: { code: 'FRAME_ABORTED' } };
    if (!sink.writable) return { ok: false, error: { code: 'FRAME_SINK_CLOSED' } };
    if (!sink.writableNeedDrain) return WRITTEN;
    await nextSinkEvent(sink, signal);
  }
}

function nextSinkEvent(sink: FrameSink, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const settle = (): void => {
      for (const event of EVENTS) sink.off(event, settle);
      signal.removeEventListener('abort', settle);
      resolve();
    };
    for (const event of EVENTS) sink.once(event, settle);
    signal.addEventListener('abort', settle, { once: true });
  });
}
