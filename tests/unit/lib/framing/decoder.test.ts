// Decodificador de lib/framing (012 FR-005, 015 FR-045): entrega cada carga completa sin importar cómo llegan los
// trozos, falla en el primer byte de una marca ajena, valida el largo antes de reservar y no se resincroniza.
import { describe, expect, it } from 'vitest';

import { FrameDecoder, FrameFormat } from '@lib/framing';

import { concatBytes, format, frameBytes, MAGIC, MAX } from './frames.ts';

function drain(decoder: FrameDecoder): Uint8Array[] {
  const frames: Uint8Array[] = [];
  for (;;) {
    const next = decoder.next();
    if (!next.ok) throw new Error(next.error.code);
    if (next.value === undefined) return frames;
    frames.push(next.value);
  }
}

describe('FrameDecoder', () => {
  it('decodes two frames that arrive in one chunk', () => {
    const decoder = new FrameDecoder(format);
    decoder.push(concatBytes([frameBytes([1, 2, 3]), frameBytes([4])]));

    expect(drain(decoder)).toEqual([Uint8Array.of(1, 2, 3), Uint8Array.of(4)]);
    expect(decoder.finish()).toEqual({ ok: true, value: undefined });
  });

  it('decodes a frame that arrives one byte at a time', () => {
    const decoder = new FrameDecoder(format);
    const frames: Uint8Array[] = [];
    for (const byte of frameBytes([9, 8])) {
      decoder.push(Uint8Array.of(byte));
      frames.push(...drain(decoder));
    }

    expect(frames).toEqual([Uint8Array.of(9, 8)]);
  });

  it('decodes an empty payload, also as the last bytes of a chunk', () => {
    const decoder = new FrameDecoder(format);
    decoder.push(concatBytes([frameBytes([]), frameBytes([])]));

    expect(drain(decoder)).toEqual([new Uint8Array(0), new Uint8Array(0)]);
  });

  it('accepts a payload of exactly the maximum', () => {
    const decoder = new FrameDecoder(format);
    decoder.push(frameBytes(Array.from({ length: MAX }, () => 1)));

    expect(drain(decoder)[0]?.length).toBe(MAX);
  });

  it('returns a copy that a later chunk cannot change', () => {
    const decoder = new FrameDecoder(format);
    const chunk = frameBytes([5]);
    decoder.push(chunk);
    const [frame] = drain(decoder);
    chunk.fill(0);

    expect(frame).toEqual(Uint8Array.of(5));
  });

  it('fails at the first byte of a foreign magic, before the rest of the header', () => {
    const decoder = new FrameDecoder(format);
    decoder.push(new TextEncoder().encode('h'));

    expect(decoder.next()).toEqual({ ok: false, error: { code: 'FRAME_BAD_MAGIC' } });
  });

  it('fails when the magic breaks in its last byte', () => {
    const decoder = new FrameDecoder(format);
    decoder.push(frameBytes([1], [MAGIC[0], MAGIC[1], MAGIC[2], 0]));

    expect(decoder.next()).toEqual({ ok: false, error: { code: 'FRAME_BAD_MAGIC' } });
  });

  it('rejects a length above the maximum as soon as the header is complete', () => {
    const decoder = new FrameDecoder(format);
    // Cabecera de 4 GiB − 1 sin carga: tiene que fallar sin esperar ni reservar esos bytes.
    decoder.push(Uint8Array.from([...MAGIC, 0xff, 0xff, 0xff, 0xff]));

    expect(decoder.next()).toEqual({ ok: false, error: { code: 'FRAME_TOO_LARGE' } });
  });

  it('rejects the maximum plus one', () => {
    const decoder = new FrameDecoder(new FrameFormat(MAGIC, 2));
    decoder.push(frameBytes([1, 2, 3]));

    expect(decoder.next()).toEqual({ ok: false, error: { code: 'FRAME_TOO_LARGE' } });
  });

  it('never resynchronizes: a valid frame after a broken one is not delivered', () => {
    const decoder = new FrameDecoder(format);
    decoder.push(Uint8Array.of(0));
    expect(decoder.next().ok).toBe(false);
    decoder.push(frameBytes([1]));

    expect(decoder.next()).toEqual({ ok: false, error: { code: 'FRAME_BAD_MAGIC' } });
    expect(decoder.finish()).toEqual({ ok: false, error: { code: 'FRAME_BAD_MAGIC' } });
  });

  it.each([
    ['a partial magic', Uint8Array.of(MAGIC[0])],
    ['a partial length', Uint8Array.from([...MAGIC, 0])],
    ['a partial payload', frameBytes([1, 2, 3]).subarray(0, 9)],
    ['a header without its payload', frameBytes([1]).subarray(0, 8)],
  ])('reports FRAME_TRUNCATED when the source ends inside %s', (_case, bytes) => {
    const decoder = new FrameDecoder(format);
    decoder.push(bytes);
    drain(decoder);

    expect(decoder.finish()).toEqual({ ok: false, error: { code: 'FRAME_TRUNCATED' } });
    expect(decoder.next()).toEqual({ ok: false, error: { code: 'FRAME_TRUNCATED' } });
  });

  it('finishes cleanly with no input at all', () => {
    expect(new FrameDecoder(format).finish()).toEqual({ ok: true, value: undefined });
  });

  it('refuses a new chunk while the previous one still has bytes', () => {
    const decoder = new FrameDecoder(format);
    decoder.push(concatBytes([frameBytes([1]), frameBytes([2])]));
    decoder.next();

    expect(() => {
      decoder.push(frameBytes([3]));
    }).toThrow(/next\(\)/u);
  });

  it('accepts an empty chunk', () => {
    const decoder = new FrameDecoder(format);
    decoder.push(new Uint8Array(0));

    expect(decoder.next()).toEqual({ ok: true, value: undefined });
  });
});
