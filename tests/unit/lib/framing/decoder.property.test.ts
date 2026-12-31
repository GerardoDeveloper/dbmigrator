// Propiedad del decodificador (§16.2 técnica 10, 012 FR-005): partir la misma secuencia de tramas en cualquier punto
// entrega las mismas cargas, en el mismo orden; y cortarla antes del final siempre se informa como trama cortada.
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { FrameDecoder } from '@lib/framing';

import { PROPERTY_PARAMS } from '../../../support/property.ts';

import { concatBytes, format, frameBytes, MAX } from './frames.ts';

const payloads = fc.array(fc.array(fc.integer({ min: 0, max: 255 }), { maxLength: MAX }), { maxLength: 8 });

function decodeInChunks(bytes: Uint8Array, cuts: readonly number[]): { frames: number[][]; finish: string } {
  const decoder = new FrameDecoder(format);
  const frames: number[][] = [];
  const points = [0, ...[...new Set(cuts)].filter((cut) => cut > 0 && cut < bytes.length).sort((a, b) => a - b)];
  for (let index = 0; index < points.length; index += 1) {
    decoder.push(bytes.subarray(points[index], points[index + 1] ?? bytes.length));
    for (let next = decoder.next(); next.ok && next.value !== undefined; next = decoder.next()) {
      frames.push(Array.from(next.value));
    }
  }
  const finish = decoder.finish();
  return { frames, finish: finish.ok ? 'ok' : finish.error.code };
}

describe('FrameDecoder properties', () => {
  it('delivers the same payloads whatever the chunk boundaries', async () => {
    await fc.assert(
      fc.property(payloads, fc.array(fc.nat()), (frames, rawCuts) => {
        const bytes = concatBytes(frames.map((payload) => frameBytes(payload)));
        const cuts = rawCuts.map((cut) => (bytes.length === 0 ? 0 : cut % bytes.length));

        expect(decodeInChunks(bytes, cuts)).toEqual({ frames, finish: 'ok' });
      }),
      PROPERTY_PARAMS,
    );
  });

  it('reports a cut stream as truncated, never as complete', async () => {
    await fc.assert(
      fc.property(payloads, fc.nat(), fc.array(fc.nat()), (frames, rawEnd, rawCuts) => {
        const whole = concatBytes([...frames.map((payload) => frameBytes(payload)), frameBytes([1])]);
        const end = 1 + (rawEnd % (whole.length - 1));
        const cut = whole.subarray(0, end);
        const boundaries = new Set<number>();
        let offset = 0;
        for (const payload of [...frames, [1]]) {
          offset += 8 + payload.length;
          boundaries.add(offset);
        }

        const result = decodeInChunks(
          cut,
          rawCuts.map((value) => value % end),
        );

        expect(result.finish).toBe(boundaries.has(end) ? 'ok' : 'FRAME_TRUNCATED');
      }),
      PROPERTY_PARAMS,
    );
  });
});
