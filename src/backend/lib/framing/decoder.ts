// Decodificador de tramas por *streaming* (012 FR-005; 015 FR-042, FR-045): recibe trozos de cualquier tamaño y
// entrega cada carga completa. Memoria acotada: la cabecera (marca + 4 bytes) y, a lo sumo, una carga, que se reserva
// recién cuando el largo ya se validó contra el máximo. Cada byte se copia una sola vez: nada de concatenar trozos.
import { FrameFormat, type FrameResult, type FramingError } from './format';

const EMPTY = new Uint8Array(0);
/** Resultado de `next` cuando el trozo actual se terminó sin completar una trama. */
const NEED_MORE: FrameResult<undefined, never> = { ok: true, value: undefined };

/**
 * Decodificador de tramas con estado propio. Uso: `push(trozo)` y después `next()` hasta que devuelva
 * `ok(undefined)`; al cerrarse la fuente, `finish()`.
 */
export class FrameDecoder {
  readonly #format: FrameFormat;
  readonly #header: Uint8Array;
  readonly #headerView: DataView;
  #headerFill = 0;
  #payload: Uint8Array | undefined;
  #payloadFill = 0;
  #chunk: Uint8Array = EMPTY;
  #offset = 0;
  #failure: FramingError | undefined;

  constructor(format: FrameFormat) {
    this.#format = format;
    this.#header = new Uint8Array(format.headerBytes);
    this.#headerView = new DataView(this.#header.buffer);
  }

  push(chunk: Uint8Array): void {
    if (this.#offset < this.#chunk.length) {
      throw new Error('FrameDecoder.push: el trozo anterior todavía tiene bytes sin leer; llamá a next() primero');
    }
    this.#chunk = chunk;
    this.#offset = 0;
  }

  next(): FrameResult<Uint8Array | undefined, FramingError> {
    if (this.#failure !== undefined) return { ok: false, error: this.#failure };
    for (;;) {
      if (this.#payload !== undefined) return this.#fillPayload(this.#payload);
      if (this.#offset >= this.#chunk.length) return NEED_MORE;
      const failure = this.#readHeader();
      if (failure !== undefined) return this.#fail(failure);
    }
  }

  finish(): FrameResult<void, FramingError> {
    if (this.#failure !== undefined) return { ok: false, error: this.#failure };
    if (this.#headerFill > 0 || this.#payload !== undefined) return this.#fail({ code: 'FRAME_TRUNCATED' });
    return { ok: true, value: undefined };
  }

  #readHeader(): FramingError | undefined {
    const format = this.#format;
    while (this.#headerFill < format.headerBytes && this.#offset < this.#chunk.length) {
      const byte = this.#chunk[this.#offset] ?? 0;
      // La marca se compara byte a byte: un texto suelto en la tubería falla en su primer byte, sin esperar al resto.
      if (this.#headerFill < format.magicLength && !format.magicByteMatches(this.#headerFill, byte)) {
        return { code: 'FRAME_BAD_MAGIC' };
      }
      this.#header[this.#headerFill] = byte;
      this.#headerFill += 1;
      this.#offset += 1;
    }
    if (this.#headerFill < format.headerBytes) return undefined;
    const length = this.#headerView.getUint32(format.magicLength, false);
    // Se valida antes de reservar: un largo de 4 GiB escrito por error no llega a pedir memoria.
    if (length > format.maxPayloadBytes) return { code: 'FRAME_TOO_LARGE' };
    this.#headerFill = 0;
    this.#payload = new Uint8Array(length);
    this.#payloadFill = 0;
    return undefined;
  }

  #fillPayload(payload: Uint8Array): FrameResult<Uint8Array | undefined, FramingError> {
    const available = Math.min(this.#chunk.length - this.#offset, payload.length - this.#payloadFill);
    if (available > 0) {
      payload.set(this.#chunk.subarray(this.#offset, this.#offset + available), this.#payloadFill);
      this.#payloadFill += available;
      this.#offset += available;
    }
    if (this.#payloadFill < payload.length) return NEED_MORE;
    this.#payload = undefined;
    return { ok: true, value: payload };
  }

  #fail(failure: FramingError): FrameResult<never, FramingError> {
    // El canal queda roto: se sueltan el trozo y la carga a medias para no retener memoria.
    this.#failure = failure;
    this.#chunk = EMPTY;
    this.#offset = 0;
    this.#payload = undefined;
    return { ok: false, error: failure };
  }
}
