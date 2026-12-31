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
  /**
   * Escribe bytes en el destino.
   *
   * @param chunk - Bytes a escribir.
   * @returns `false` si el búfer quedó lleno y conviene esperar `drain`.
   */
  write(chunk: Uint8Array): boolean;
  /** `true` mientras el destino acepta escrituras; `false` tras cerrarse o fallar. */
  readonly writable: boolean;
  /** `true` si el búfer superó su límite y hay que esperar el evento `drain`. */
  readonly writableNeedDrain: boolean;
  /**
   * Suscribe `listener` a un evento, para una sola vez.
   *
   * @param event - Evento a escuchar.
   * @param listener - Función que se llama al ocurrir el evento.
   */
  once(event: FrameSinkEvent, listener: () => void): unknown;
  /**
   * Quita `listener` de un evento. Quitar uno que no está suscrito no hace nada.
   *
   * @param event - Evento del que se quita el listener.
   * @param listener - Función que se quita.
   */
  off(event: FrameSinkEvent, listener: () => void): unknown;
}

const WRITTEN: FrameResult<void, never> = { ok: true, value: undefined };
const EVENTS: readonly FrameSinkEvent[] = ['drain', 'close', 'error'];

/**
 * Escribe tramas en un destino y respeta su contrapresión.
 *
 * Porqué: el destino es la forma mínima `FrameSink`, no un `Writable` concreto. Así el módulo no depende de Node y las
 * pruebas usan un doble.
 */
export class FrameWriter {
  readonly #sink: FrameSink;
  readonly #format: FrameFormat;

  /**
   * Guarda el destino y el formato con los que se arma cada cabecera.
   *
   * Efectos: ninguno; no escribe nada hasta `write`.
   *
   * @param sink - Destino de bytes; el escritor no lo cierra.
   * @param format - Marca y tope de carga de las tramas.
   */
  constructor(sink: FrameSink, format: FrameFormat) {
    this.#sink = sink;
    this.#format = format;
  }

  /**
   * Escribe una trama completa: cabecera y carga, en ese orden y sin nada intercalado.
   *
   * Porqué: espera `drain` antes de escribir si el destino lo pide, así la memoria en tránsito queda acotada. Cabecera
   * y carga van en dos `write` seguidos, sin `await` entre ellos: dos escrituras concurrentes no mezclan sus tramas.
   *
   * Contrato: resuelve cuando la trama quedó en el búfer del destino, no cuando llegó al otro extremo. Si `write` del
   * destino devuelve `false`, la espera llega en la escritura siguiente.
   *
   * Errores: `FRAME_TOO_LARGE` si la carga supera el tope (no escribe nada); `FRAME_ABORTED` si la señal se cancela
   * mientras espera `drain`; `FRAME_SINK_CLOSED` si el destino ya no es escribible.
   *
   * Efectos: escribe en el destino (E/S). Complejidad: O(m) tiempo y memoria extra para la cabecera; la carga no se
   * copia.
   *
   * @param payload - Carga ya serializada.
   * @param signal - Cancela la espera de `drain`.
   * @returns `ok` si se escribió, o `err` con el código.
   */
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

/**
 * Espera hasta que el destino acepte una escritura, o devuelve el motivo por el que no puede.
 *
 * Porqué: el bucle vuelve a mirar el estado después de cada evento. Un `drain` puede llegar con el destino ya cerrado o
 * con la señal cancelada.
 *
 * Errores: `FRAME_ABORTED` si la señal ya estaba cancelada o se cancela durante la espera; `FRAME_SINK_CLOSED` si el
 * destino dejó de ser escribible.
 *
 * Efectos: suscribe y quita listeners en el destino y en la señal, solo durante la espera. Complejidad: O(1) memoria por
 * espera.
 *
 * @param sink - Destino a vigilar.
 * @param signal - Señal que corta la espera.
 * @returns `ok` cuando el destino acepta una escritura; `err` con el código en otro caso.
 */
async function whenWritable(sink: FrameSink, signal: AbortSignal): Promise<FrameResult<void, FrameWriteError>> {
  for (;;) {
    if (signal.aborted) return { ok: false, error: { code: 'FRAME_ABORTED' } };
    if (!sink.writable) return { ok: false, error: { code: 'FRAME_SINK_CLOSED' } };
    if (!sink.writableNeedDrain) return WRITTEN;
    await nextSinkEvent(sink, signal);
  }
}

/**
 * Devuelve una promesa que se resuelve en el primer evento del destino (`drain`, `close` o `error`) o en la cancelación.
 *
 * Porqué: escucha los tres eventos porque cualquiera de ellos cambia lo que `whenWritable` debe decidir.
 *
 * Efectos: suscribe y quita listeners en el destino y en la señal. Complejidad: O(1) tiempo y memoria.
 *
 * @param sink - Destino a escuchar.
 * @param signal - Señal de cancelación; se escucha una sola vez.
 * @returns Promesa sin valor que se resuelve en el primer evento o en la cancelación.
 */
function nextSinkEvent(sink: FrameSink, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    /**
     * Corta la espera: quita los listeners del destino y de la señal, y resuelve la promesa.
     *
     * Porqué: el mismo cierre sirve para cualquier evento. Quitar todos los listeners evita que una espera deje
     * suscripciones colgadas. Llamarlo dos veces no tiene efecto extra: `resolve` ignora la segunda.
     */
    const settle = (): void => {
      for (const event of EVENTS) sink.off(event, settle);
      signal.removeEventListener('abort', settle);
      resolve();
    };
    for (const event of EVENTS) sink.once(event, settle);
    signal.addEventListener('abort', settle, { once: true });
  });
}
