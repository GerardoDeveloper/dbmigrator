// Formato de trama (012 FR-005, NC-012.6; 015 FR-042): marca fija + longitud + carga. Módulo genérico: no conoce la
// app ni el contenido de la carga; la marca y el tamaño máximo los elige quien lo usa.
//
// Bytes exactos de una trama, en orden y sin relleno:
//   [0 .. m)        marca fija, m bytes (m = largo de la marca elegida, al menos 1)
//   [m .. m + 4)    largo de la carga, entero sin signo de 32 bits en big-endian (orden de red)
//   [m + 4 .. )     carga, exactamente «largo» bytes
// Una trama con otra marca, con un largo mayor que el máximo o cortada antes de terminar es inválida.

/** Bytes del prefijo de longitud: un `uint32` big-endian. */
export const LENGTH_PREFIX_BYTES = 4;
// Mayor largo que cabe en el prefijo de 32 bits.
const MAX_UINT32 = 0xffff_ffff;
// Mayor valor de un byte.
const BYTE_MAX = 0xff;

/** Resultado sin dependencias de la app: la misma forma que `Result` de `shared`, que `lib` no puede importar. */
export type FrameResult<T, E> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: E };

/** Códigos de una trama inválida. Una vez que aparece uno, el canal está roto: no se resincroniza. */
export type FramingErrorCode = 'FRAME_BAD_MAGIC' | 'FRAME_TOO_LARGE' | 'FRAME_TRUNCATED';

/** Error de enmarcado: solo el código, nunca bytes de la trama. */
export interface FramingError {
  readonly code: FramingErrorCode;
}

/**
 * Marca y tamaño máximo de un canal, validados una vez.
 */
export class FrameFormat {
  readonly #magic: Uint8Array;
  readonly maxPayloadBytes: number;
  readonly headerBytes: number;

  constructor(magic: ArrayLike<number>, maxPayloadBytes: number) {
    if (magic.length === 0) throw new RangeError('FrameFormat: la marca necesita al menos un byte');
    for (let index = 0; index < magic.length; index += 1) {
      const byte = magic[index];
      if (byte === undefined || !Number.isInteger(byte) || byte < 0 || byte > BYTE_MAX) {
        throw new RangeError('FrameFormat: la marca solo admite bytes (enteros de 0 a 255)');
      }
    }
    if (!Number.isSafeInteger(maxPayloadBytes) || maxPayloadBytes < 0 || maxPayloadBytes > MAX_UINT32) {
      throw new RangeError('FrameFormat: el máximo de carga es un entero entre 0 y 2^32 - 1');
    }
    this.#magic = Uint8Array.from(magic);
    this.maxPayloadBytes = maxPayloadBytes;
    this.headerBytes = this.#magic.length + LENGTH_PREFIX_BYTES;
  }

  get magicLength(): number {
    return this.#magic.length;
  }

  magicByteMatches(index: number, byte: number): boolean {
    return this.#magic[index] === byte;
  }

  header(payloadLength: number): FrameResult<Uint8Array, FramingError> {
    if (!Number.isSafeInteger(payloadLength) || payloadLength < 0 || payloadLength > this.maxPayloadBytes) {
      return { ok: false, error: { code: 'FRAME_TOO_LARGE' } };
    }
    const header = new Uint8Array(this.headerBytes);
    header.set(this.#magic, 0);
    new DataView(header.buffer).setUint32(this.#magic.length, payloadLength, false);
    return { ok: true, value: header };
  }
}
