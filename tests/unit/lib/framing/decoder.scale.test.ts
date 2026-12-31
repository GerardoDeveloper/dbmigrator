// Prueba de escala del decodificador (015 FR-045, NC-015.7): con N y con 10·N tramas que llegan byte a byte, los bytes
// copiados crecen en forma lineal. Cuenta las copias (Uint8Array.prototype.set) y no el reloj: una versión que
// concatena trozos copiaría lo acumulado una y otra vez y crecería en forma cuadrática.
import { describe, expect, it, vi } from 'vitest';

import { FrameDecoder } from '@lib/framing';

import { assertScale, MIN_SCALE_SIZE, type OperationCounter } from '../../../support/scale.ts';

import { concatBytes, format, frameBytes } from './frames.ts';

const PAYLOAD = Array.from({ length: 16 }, (_, index) => index);
// Trozos de 3 bytes: cortan cabeceras y cargas en puntos distintos de cada trama.
const CHUNK_BYTES = 3;

function decodeAll(n: number, counter: OperationCounter): undefined {
  const bytes = concatBytes(Array.from({ length: n }, () => frameBytes(PAYLOAD)));
  // El espía deja pasar cada llamada al `set` original y la registra: se cuentan los bytes copiados.
  const spy = vi.spyOn(Uint8Array.prototype, 'set');
  const decoder = new FrameDecoder(format);
  let frames = 0;
  for (let start = 0; start < bytes.length; start += CHUNK_BYTES) {
    counter.tick();
    decoder.push(bytes.subarray(start, start + CHUNK_BYTES));
    for (let next = decoder.next(); next.ok && next.value !== undefined; next = decoder.next()) frames += 1;
  }
  for (const [source] of spy.mock.calls) counter.tick(Math.max(1, source.length));
  spy.mockRestore();
  if (frames !== n) throw new Error(`se esperaban ${String(n)} tramas y llegaron ${String(frames)}`);
  return undefined;
}

describe('FrameDecoder scale', () => {
  it('copies each byte a bounded number of times: linear in the number of frames', () => {
    const measurement = assertScale({ size: MIN_SCALE_SIZE, growth: 'linear', run: decodeAll });

    expect(measurement.ratio).toBeLessThanOrEqual(measurement.limit);
  });
});
