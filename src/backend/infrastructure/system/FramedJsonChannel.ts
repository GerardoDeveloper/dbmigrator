// Canal de mensajes JSON sobre tramas (012 FR-005, NC-012.6): cada mensaje es un objeto JSON en UTF-8 dentro de una
// trama de lib/framing. Patrón: Adapter, porque une las tuberías de Node con un canal tipado que valida con el `decode`
// del protocolo de cada lado. Un byte, un JSON o un mensaje inválido rompe el canal (FR-005 (b)): la lectura termina
// con un código fijo y nada de lo recibido vuelve en el error.
import { FrameWriter, readFrames, type FrameFormat, type FrameSink, type FrameWriteError } from '@lib/framing';
import type { Result } from '@shared/result';

/** Códigos con los que termina la escucha de un canal roto o cancelado. */
export type ChannelFailureCode =
  | 'FRAME_BAD_MAGIC'
  | 'FRAME_TOO_LARGE'
  | 'FRAME_TRUNCATED'
  | 'FRAME_ABORTED'
  | 'CHANNEL_INVALID_JSON'
  | 'CHANNEL_INVALID_MESSAGE';

/** Falla de la escucha: solo el código. */
export interface ChannelFailure {
  readonly code: ChannelFailureCode;
}

/** Qué hace la escucha después de un mensaje: seguir leyendo o terminar con `ok`. */
export type ListenStep = 'continue' | 'stop';

/** Partes de un canal: de dónde se leen las tramas, a dónde se escriben y cómo se valida un mensaje recibido. */
export interface FramedJsonChannelParts<In> {
  readonly input: AsyncIterable<Uint8Array>;
  readonly output: FrameSink;
  readonly format: FrameFormat;
  readonly decode: (raw: unknown) => Result<In, unknown>;
}

/** Canal tipado: recibe `In` ya validados y envía `Out`. */
export interface MessageChannel<In, Out> {
  listen(
    onMessage: (message: In) => ListenStep | Promise<ListenStep>,
    signal: AbortSignal,
  ): Promise<Result<void, ChannelFailure>>;
  send(message: Out, signal: AbortSignal): Promise<Result<void, FrameWriteError>>;
}

const OK: Result<void, never> = { ok: true, value: undefined };
const STOPPED = Symbol('stopped');

export class FramedJsonChannel<In, Out> implements MessageChannel<In, Out> {
  readonly #parts: FramedJsonChannelParts<In>;
  readonly #writer: FrameWriter;
  readonly #encoder = new TextEncoder();
  // `fatal`: una secuencia UTF-8 inválida lanza en vez de reemplazarse por U+FFFD y pasar como texto válido.
  readonly #decoder = new TextDecoder('utf-8', { fatal: true });

  constructor(parts: FramedJsonChannelParts<In>) {
    this.#parts = parts;
    this.#writer = new FrameWriter(parts.output, parts.format);
  }

  async listen(
    onMessage: (message: In) => ListenStep | Promise<ListenStep>,
    signal: AbortSignal,
  ): Promise<Result<void, ChannelFailure>> {
    const result = await readFrames<ChannelFailure | typeof STOPPED>(this.#parts.input, this.#parts.format, {
      signal,
      onFrame: async (payload) => {
        const message = this.#parse(payload);
        if (!message.ok) return message;
        return (await onMessage(message.value)) === 'stop' ? { ok: false, error: STOPPED } : OK;
      },
    });
    if (result.ok || result.error === STOPPED) return OK;
    return { ok: false, error: { code: result.error.code } };
  }

  send(message: Out, signal: AbortSignal): Promise<Result<void, FrameWriteError>> {
    return this.#writer.write(this.#encoder.encode(JSON.stringify(message)), signal);
  }

  #parse(payload: Uint8Array): Result<In, ChannelFailure> {
    let raw: unknown;
    try {
      raw = JSON.parse(this.#decoder.decode(payload));
    } catch {
      // El error de JSON.parse cita el texto recibido: se descarta y queda solo el código.
      return { ok: false, error: { code: 'CHANNEL_INVALID_JSON' } };
    }
    const decoded = this.#parts.decode(raw);
    return decoded.ok ? decoded : { ok: false, error: { code: 'CHANNEL_INVALID_MESSAGE' } };
  }
}
