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

  /**
   * Prepara el decodificador para leer tramas con el formato dado.
   *
   * Porqué: reserva solo la cabecera (marca y largo). La carga se reserva después, cuando su largo ya se validó.
   *
   * Efectos: reserva la cabecera; no hace E/S. Complejidad: O(h) tiempo y memoria; h = largo de la cabecera.
   *
   * @param format - Marca y tope de carga; el decodificador no lo modifica.
   */
  constructor(format: FrameFormat) {
    this.#format = format;
    this.#header = new Uint8Array(format.headerBytes);
    this.#headerView = new DataView(this.#header.buffer);
  }

  /**
   * Entrega un trozo de bytes para que `next` lo recorra.
   *
   * Porqué: guarda una referencia al trozo, no una copia. Por eso el llamador no debe modificarlo hasta que `next`
   * devuelva `ok(undefined)`.
   *
   * Errores: lanza `Error` si el trozo anterior todavía tiene bytes sin leer. Es un error de uso, no de la trama: no
   * rompe el canal.
   *
   * Efectos: ninguno fuera del objeto; no hace E/S. Complejidad: O(1) tiempo y memoria.
   *
   * @param chunk - Trozo recibido de la fuente, de cualquier largo (también vacío).
   * @throws {Error} Si el trozo anterior no se terminó de leer con `next()`. Es un error de uso, no de la trama.
   */
  push(chunk: Uint8Array): void {
    if (this.#offset < this.#chunk.length) {
      throw new Error('FrameDecoder.push: el trozo anterior todavía tiene bytes sin leer; llamá a next() primero');
    }
    this.#chunk = chunk;
    this.#offset = 0;
  }

  /**
   * Avanza en el trozo actual y devuelve la siguiente carga completa, o pide más bytes.
   *
   * Contrato: se llama en bucle después de cada `push`, hasta que devuelve `ok(undefined)`. Cada carga entregada es un
   * `Uint8Array` nuevo: el llamador puede guardarla sin que el decodificador la toque después. Una carga de 0 bytes es
   * válida.
   *
   * Errores: `FRAME_BAD_MAGIC` si un byte de la marca no coincide; `FRAME_TOO_LARGE` si el largo supera el tope. Ambos
   * rompen el canal: esta llamada y las siguientes devuelven el mismo error.
   *
   * Efectos: ninguno de E/S. Memoria: reserva la carga solo después de validar su largo.
   * Complejidad: O(b) tiempo, b = bytes del trozo consumidos en esta llamada (sumados, O(total de bytes)); O(h + L_max)
   * memoria, con L_max el tope de carga.
   *
   * @returns `ok` con la carga; `ok(undefined)` si el trozo se terminó sin completar una trama; `err` con el código.
   */
  next(): FrameResult<Uint8Array | undefined, FramingError> {
    if (this.#failure !== undefined) return { ok: false, error: this.#failure };
    for (;;) {
      if (this.#payload !== undefined) return this.#fillPayload(this.#payload);
      if (this.#offset >= this.#chunk.length) return NEED_MORE;
      const failure = this.#readHeader();
      if (failure !== undefined) return this.#fail(failure);
    }
  }

  /**
   * Cierra la secuencia de tramas: confirma que la fuente terminó en un borde de trama.
   *
   * Porqué: un corte a mitad de una trama no es un final limpio. Por eso es un error y no un `ok`.
   *
   * Errores: `FRAME_TRUNCATED` si quedó una cabecera o una carga incompleta. Si el canal ya estaba roto, devuelve ese
   * mismo error.
   *
   * Efectos: ninguno; no hace E/S. Complejidad: O(1) tiempo y memoria.
   *
   * @returns `ok(undefined)` si el corte cayó entre dos tramas; `err` con el código en otro caso.
   */
  finish(): FrameResult<void, FramingError> {
    if (this.#failure !== undefined) return { ok: false, error: this.#failure };
    if (this.#headerFill > 0 || this.#payload !== undefined) return this.#fail({ code: 'FRAME_TRUNCATED' });
    return { ok: true, value: undefined };
  }

  /**
   * Copia bytes del trozo a la cabecera hasta completarla. Al completarla, valida el largo y reserva la carga.
   *
   * Porqué: la marca se compara en cada byte, para fallar apenas llega un texto suelto. El largo se valida antes de
   * reservar: un largo escrito por error (4 GiB) no pide memoria.
   *
   * Efectos: cambia el estado interno; no hace E/S. Complejidad: O(h) tiempo y memoria por trama; h = largo de la
   * cabecera.
   *
   * @returns `undefined` si la cabecera quedó completa o el trozo se agotó; el código de error si la trama es inválida.
   */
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

  /**
   * Copia al buffer de la carga lo que quede del trozo actual, y entrega la carga cuando está completa.
   *
   * Porqué: copia por tramos (`set` sobre un `subarray`): cada byte se copia una sola vez y nunca se concatenan trozos.
   *
   * Efectos: cambia el buffer de la carga y el offset del trozo; no hace E/S.
   * Complejidad: O(c) tiempo, c = bytes copiados en esta llamada; O(1) memoria extra.
   *
   * @param payload - Buffer de la carga en curso, con el largo ya validado.
   * @returns `ok` con la carga completa, o `ok(undefined)` si todavía faltan bytes. No devuelve `err`.
   */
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

  /**
   * Marca el canal como roto y suelta el trozo y la carga a medias.
   *
   * Porqué: una trama inválida no se puede resincronizar. Soltar los buffers evita retener memoria de un canal muerto.
   *
   * Efectos: cambia solo el estado interno; no hace E/S. Complejidad: O(1) tiempo y memoria.
   *
   * @param failure - Error de enmarcado que cierra el canal.
   * @returns El mismo `failure` como `err`, para que quien llama lo devuelva en una línea.
   */
  #fail(failure: FramingError): FrameResult<never, FramingError> {
    // El canal queda roto: se sueltan el trozo y la carga a medias para no retener memoria.
    this.#failure = failure;
    this.#chunk = EMPTY;
    this.#offset = 0;
    this.#payload = undefined;
    return { ok: false, error: failure };
  }
}
