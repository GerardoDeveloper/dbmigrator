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
  | 'FRAME_SOURCE_FAILED'
  | 'CHANNEL_INVALID_JSON'
  | 'CHANNEL_INVALID_MESSAGE';

/** Falla de la escucha: solo el código. */
export interface ChannelFailure {
  readonly code: ChannelFailureCode;
}

/**
 * Error de un envío: los de `FrameWriter` (`FRAME_TOO_LARGE`, `FRAME_SINK_CLOSED`, `FRAME_ABORTED`) o
 * `CHANNEL_UNENCODABLE`, si el mensaje no tiene forma JSON (un `bigint`, un ciclo o un getter que lanza). Solo lleva el
 * código: el mensaje no se cita, porque puede traer datos.
 */
export type ChannelSendError = FrameWriteError | { readonly code: 'CHANNEL_UNENCODABLE' };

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
export interface JsonMessageChannel<In, Out> {
  /**
   * Escucha mensajes validados hasta que `onMessage` pide parar, la fuente termina, la señal se cancela o el canal falla.
   *
   * @param onMessage - Recibe cada mensaje ya validado y decide si se sigue leyendo.
   * @param signal - Cancela la escucha.
   * @returns `ok` al parar o al terminar la fuente; `err` con el código de la falla.
   */
  listen(
    onMessage: (message: In) => ListenStep | Promise<ListenStep>,
    signal: AbortSignal,
  ): Promise<Result<void, ChannelFailure>>;
  /**
   * Envía un mensaje al otro extremo.
   *
   * Errores: `CHANNEL_UNENCODABLE` si el mensaje no se puede serializar a JSON, y los códigos de escritura de `FrameWriter`.
   *
   * @param message - Mensaje ya tipado de salida.
   * @param signal - Cancela la espera de `drain`.
   * @returns `ok` cuando la trama quedó en el búfer del destino; `err` con el código de la falla.
   */
  send(message: Out, signal: AbortSignal): Promise<Result<void, ChannelSendError>>;
}

const OK: Result<void, never> = { ok: true, value: undefined };
const STOPPED = Symbol('stopped');
const UNENCODABLE: Result<never, ChannelSendError> = { ok: false, error: { code: 'CHANNEL_UNENCODABLE' } };

/**
 * Canal de mensajes JSON sobre tramas: lee y escribe objetos JSON en UTF-8 dentro de tramas de `lib/framing`.
 *
 * Patrón: Adapter, porque implementa `JsonMessageChannel` sobre `lib/framing` y las tuberías de Node, que no conocen el
 * protocolo. Cada mensaje recibido pasa por el `decode` del protocolo antes de llegar al consumidor.
 *
 * Porqué: un byte, un JSON o un mensaje inválido rompe el canal (012 FR-005 (b)). La falla sale con un código fijo y nada
 * de lo recibido vuelve en el error.
 *
 * Efectos: E/S sobre `input` y `output`. Memoria: una trama a la vez, sin acumular mensajes.
 */
export class FramedJsonChannel<In, Out> implements JsonMessageChannel<In, Out> {
  readonly #parts: FramedJsonChannelParts<In>;
  readonly #writer: FrameWriter;
  readonly #encoder = new TextEncoder();
  // `fatal`: una secuencia UTF-8 inválida lanza en vez de reemplazarse por U+FFFD y pasar como texto válido.
  // `ignoreBOM`: un BOM inicial queda en el texto y `JSON.parse` lo rechaza, igual que serde del lado del shell.
  readonly #decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

  /**
   * Arma el canal con sus partes. El escritor de tramas sale de `output` y `format`.
   *
   * Efectos: ninguno; no lee ni escribe hasta `listen` o `send`.
   *
   * @param parts - Fuente, destino, formato de trama y validador de mensajes.
   */
  constructor(parts: FramedJsonChannelParts<In>) {
    this.#parts = parts;
    this.#writer = new FrameWriter(parts.output, parts.format);
  }

  /**
   * Escucha mensajes hasta que `onMessage` pide parar, la fuente termina, la señal se cancela o una trama falla.
   *
   * Contrato: `onMessage` devuelve `'stop'` para terminar con `ok`; después de eso no se vuelve a leer. No hay
   * resincronización: una trama o un mensaje inválido termina la escucha.
   *
   * Errores: `err` con `FRAME_BAD_MAGIC`, `FRAME_TOO_LARGE`, `FRAME_TRUNCATED`, `FRAME_ABORTED` o `FRAME_SOURCE_FAILED`
   * (de `lib/framing`), o `CHANNEL_INVALID_JSON` o `CHANNEL_INVALID_MESSAGE`. Si `onMessage` lanza, la promesa rechaza con
   * esa excepción: este método no la captura. El error nunca incluye el contenido recibido.
   *
   * Efectos: lee de `input` (E/S). Complejidad: O(b) tiempo, b = bytes leídos; memoria acotada por el tope de trama.
   *
   * @param onMessage - Recibe cada mensaje validado y decide si se sigue leyendo.
   * @param signal - Cancela la escucha; la falla resultante es `FRAME_ABORTED`.
   * @returns `ok` si terminó por `'stop'` o por el fin de la fuente; `err` con solo el código en otro caso.
   */
  async listen(
    onMessage: (message: In) => ListenStep | Promise<ListenStep>,
    signal: AbortSignal,
  ): Promise<Result<void, ChannelFailure>> {
    const result = await readFrames<ChannelFailure | typeof STOPPED>(this.#parts.input, this.#parts.format, {
      signal,
      /**
       * Parsea una carga y la pasa a `onMessage`; `stop` se convierte en un error interno que corta la lectura.
       *
       * Porqué: `readFrames` solo termina con `err`, así que el `stop` del consumidor viaja como un código privado y
       * se traduce a `ok` al final de `listen`.
       *
       * @param payload - Carga de una trama, sin validar.
       * @returns `ok(undefined)` si la lectura sigue; `err` con el código de `#parse` o con el marcador interno de parada.
       */
      onFrame: async (payload) => {
        const message = this.#parse(payload);
        if (!message.ok) return message;
        return (await onMessage(message.value)) === 'stop' ? { ok: false, error: STOPPED } : OK;
      },
    });
    if (result.ok || result.error === STOPPED) return OK;
    return { ok: false, error: { code: result.error.code } };
  }

  /**
   * Envía un mensaje como trama: lo serializa a JSON en UTF-8 y lo escribe con contrapresión.
   *
   * Porqué: los `bigint` no tienen forma JSON. Van como `string` decimal, nunca como número (Art. III). `JSON.stringify`
   * lanza con ellos y con los ciclos; el método lo atrapa y devuelve `CHANNEL_UNENCODABLE`, así el llamador no tiene que
   * poner un `try` por cada envío.
   *
   * Errores: `CHANNEL_UNENCODABLE` si `JSON.stringify` lanza (no escribe nada); `FRAME_TOO_LARGE` si el JSON supera el
   * tope; `FRAME_SINK_CLOSED` y `FRAME_ABORTED` como en `FrameWriter.write`. No lanza por un mensaje que no se puede
   * serializar.
   *
   * Efectos: escribe en `output` (E/S). Complejidad: O(n) tiempo y memoria; n = bytes del mensaje serializado.
   *
   * @param message - Mensaje de salida, ya tipado.
   * @param signal - Cancela la espera de `drain`.
   * @returns `ok` cuando la trama quedó en el búfer del destino; `err` con el código de escritura.
   */
  async send(message: Out, signal: AbortSignal): Promise<Result<void, ChannelSendError>> {
    let text: string;
    try {
      text = JSON.stringify(message);
    } catch {
      // `bigint`, ciclos o un getter que lanza: el mensaje no se puede enviar. El error se descarta: puede citar datos.
      return UNENCODABLE;
    }
    return this.#writer.write(this.#encoder.encode(text), signal);
  }

  /**
   * Decodifica una carga: UTF-8 estricto, después JSON, y por último la validación del sentido.
   *
   * Porqué: el decodificador UTF-8 es `fatal`, así una secuencia inválida no pasa como U+FFFD. El error de
   * `JSON.parse` cita el texto recibido, así que se descarta.
   *
   * Errores: `CHANNEL_INVALID_JSON` si el texto no es UTF-8 válido o no es JSON; `CHANNEL_INVALID_MESSAGE` si `decode`
   * lo rechaza. Nunca incluye el texto.
   *
   * Porqué del BOM: el decodificador tiene `ignoreBOM: true`, así un BOM inicial queda en el texto y `JSON.parse` lo
   * rechaza. Así el canal no acepta un mensaje que el shell (serde) también rechazaría.
   *
   * Efectos: ninguno. Complejidad: O(n) tiempo y memoria; n = tamaño de la carga.
   *
   * @param payload - Carga de una trama, sin validar.
   * @returns `ok` con el mensaje validado; `err` con el código del canal.
   */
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
