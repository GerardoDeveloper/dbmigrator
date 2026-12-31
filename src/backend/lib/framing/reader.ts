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
 * La fuente rechazó al entregar un trozo (por ejemplo, EIO o ECONNRESET en la tubería). Solo lleva el código.
 *
 * Porqué: el motivo del rechazo se descarta a propósito, porque puede citar bytes recibidos.
 */
export interface FrameSourceFailed {
  readonly code: 'FRAME_SOURCE_FAILED';
}

// Lo que devuelve `pull` cuando la fuente rechaza: el motivo se descarta porque puede citar bytes recibidos.
const SOURCE_FAILED: unique symbol = Symbol('source-failed');

/**
 * Quien recibe las cargas. `onFrame` devuelve `ok` para seguir o `err` para cortar la lectura con ese error.
 *
 * @typeParam E - Error propio del consumidor.
 */
export interface FrameConsumer<E> {
  readonly onFrame: (payload: Uint8Array) => FrameResult<void, E> | Promise<FrameResult<void, E>>;
  readonly signal: AbortSignal;
}

/**
 * Lee tramas de `source` y entrega cada carga a `consumer.onFrame`, hasta el final de la fuente, una falla o una
 * cancelación.
 *
 * Contrato: no pide el siguiente trozo mientras `onFrame` no terminó (contrapresión). Si `onFrame` devuelve `err`, la
 * lectura termina con ese error. Termina con `ok` solo en un borde de trama: un corte a mitad de trama es
 * `FRAME_TRUNCATED`. Si `onFrame` lanza, la promesa rechaza con esa excepción; este módulo no la captura.
 *
 * Errores: `FRAME_ABORTED` si `consumer.signal` se cancela, también mientras espera un trozo o mientras `onFrame` no
 * termina. `FRAME_SOURCE_FAILED` si la fuente rechaza al entregar un trozo (el motivo se descarta). Los códigos de
 * `FrameDecoder` y el `err` que devuelva el consumidor.
 *
 * Efectos: lee de `source` (E/S). Al terminar libera el iterador sin esperarlo (ver `release`).
 * Complejidad: O(b) tiempo, b = bytes leídos; O(h + L_max) memoria, con L_max el tope de carga: no crece con la
 * cantidad de tramas.
 *
 * @typeParam E - Error propio del consumidor.
 * @param source - Fuente asincrónica de trozos de bytes; se consume una sola vez.
 * @param format - Marca y tope de carga de la trama.
 * @param consumer - Recibe cada carga y la señal de cancelación.
 * @returns `ok` al terminar en borde de trama; `err` con el código de la falla o el error del consumidor.
 */
export async function readFrames<E>(
  source: AsyncIterable<Uint8Array>,
  format: FrameFormat,
  consumer: FrameConsumer<E>,
): Promise<FrameResult<void, FramingError | FrameReadAborted | FrameSourceFailed | E>> {
  const decoder = new FrameDecoder(format);
  const iterator = source[Symbol.asyncIterator]();
  try {
    for (;;) {
      const step = await raceAbort(pull(iterator), consumer.signal);
      if (step === ABORTED) return { ok: false, error: { code: 'FRAME_ABORTED' } };
      if (step === SOURCE_FAILED) return { ok: false, error: { code: 'FRAME_SOURCE_FAILED' } };
      if (step.done === true) return decoder.finish();
      decoder.push(step.value);
      const drained = await deliver(decoder, consumer);
      if (!drained.ok) return drained;
    }
  } finally {
    release(iterator);
  }
}

/**
 * Entrega al consumidor, una por una, todas las cargas completas que haya en el trozo actual del decodificador.
 *
 * Porqué: espera cada `onFrame` antes de pedir la siguiente carga, así un consumidor lento frena la lectura.
 *
 * Errores: devuelve el error del decodificador, el del consumidor, o `FRAME_ABORTED` si la señal se canceló durante
 * `onFrame`.
 *
 * Efectos: ninguno de E/S propia; `onFrame` puede hacerla. Complejidad: O(1) extra por carga; el costo de leer los
 * bytes lo cuenta `FrameDecoder.next`.
 *
 * @param decoder - Decodificador con el trozo ya entregado por `push`.
 * @param consumer - Receptor de las cargas y su señal.
 * @returns `ok(undefined)` cuando el trozo se agotó sin falla; `err` si hubo una falla.
 */
async function deliver<E>(
  decoder: FrameDecoder,
  consumer: FrameConsumer<E>,
): Promise<FrameResult<void, FramingError | FrameReadAborted | E>> {
  for (;;) {
    const frame = decoder.next();
    if (!frame.ok) return frame;
    if (frame.value === undefined) return { ok: true, value: undefined };
    // La espera de `onFrame` también atiende la señal: un consumidor colgado no deja la lectura sin salida.
    const handled = await raceAbort(Promise.resolve(consumer.onFrame(frame.value)), consumer.signal);
    if (handled === ABORTED) return { ok: false, error: { code: 'FRAME_ABORTED' } };
    if (!handled.ok) return handled;
    if (consumer.signal.aborted) return { ok: false, error: { code: 'FRAME_ABORTED' } };
  }
}

/**
 * Pide el siguiente trozo al iterador de la fuente y convierte su rechazo en `SOURCE_FAILED`.
 *
 * Porqué: `new Promise` vuelve un `throw` sincrónico de `next` en el mismo rechazo que un rechazo asincrónico. Así
 * `readFrames` trata las dos fallas igual, y el motivo no sale.
 *
 * Errores: no lanza ni rechaza: un fallo de la fuente, sincrónico o asincrónico, devuelve `SOURCE_FAILED`.
 *
 * Efectos: pide un trozo a la fuente (E/S). Complejidad: O(1) tiempo y memoria extra por trozo; el costo lo paga la
 * fuente.
 *
 * @param iterator - Iterador de la fuente, todavía abierto.
 * @returns El siguiente paso del iterador, o `SOURCE_FAILED` si la fuente falló.
 */
function pull(iterator: AsyncIterator<Uint8Array>): Promise<IteratorResult<Uint8Array> | typeof SOURCE_FAILED> {
  // `new Promise` convierte también un `throw` sincrónico de `next` en el mismo valor tipado.
  return new Promise<IteratorResult<Uint8Array>>((resolve) => {
    resolve(iterator.next());
  }).then(
    (step) => step,
    () => SOURCE_FAILED,
  );
}

/**
 * Pide a la fuente que cierre su iterador, sin esperar a que el cierre termine.
 *
 * Porqué: con un `next` pendiente, un generador encola el `return` detrás de él. Esperarlo podría no terminar nunca.
 * Un error al cerrar se descarta: la lectura ya tiene su resultado.
 *
 * Efectos: cierre de la fuente (en un `Readable` de Node, destruye el flujo y suelta el descriptor). Complejidad: O(1).
 *
 * @param iterator - Iterador de la fuente, todavía abierto.
 */
function release(iterator: AsyncIterator<Uint8Array>): void {
  // No se espera: si hay un `next` pendiente, un generador encola el `return` detrás de él y la espera no terminaría.
  // En un `Readable` de Node, `return` destruye el flujo y suelta el descriptor.
  const closing = iterator.return?.();
  if (closing !== undefined) void closing.catch(() => undefined);
}
