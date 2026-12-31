// Formato de trama de lib/framing (012 FR-005): la cabecera es la marca seguida del largo en uint32 big-endian, y el
// formato rechaza marcas y máximos que no se pueden representar.
import { describe, expect, it } from 'vitest';

import { FrameFormat, LENGTH_PREFIX_BYTES } from '@lib/framing';

import { MAGIC } from './frames.ts';

describe('FrameFormat', () => {
  it('writes the magic followed by the length as big-endian uint32', () => {
    const header = new FrameFormat(MAGIC, 0x0102_0304).header(0x0102_0304);

    expect(header).toEqual({ ok: true, value: Uint8Array.from([0xff, 0x44, 0x42, 0x4d, 1, 2, 3, 4]) });
  });

  it('counts the header as magic plus the four-byte prefix', () => {
    const format = new FrameFormat([7, 7], 10);

    expect(LENGTH_PREFIX_BYTES).toBe(4);
    expect(format.headerBytes).toBe(6);
    expect(format.magicLength).toBe(2);
    expect(format.maxPayloadBytes).toBe(10);
  });

  it('accepts an empty payload and the exact maximum', () => {
    const format = new FrameFormat(MAGIC, 3);

    expect(format.header(0).ok).toBe(true);
    expect(format.header(3).ok).toBe(true);
  });

  it.each([4, -1, 1.5, Number.NaN, 2 ** 53])('rejects a payload length of %s with FRAME_TOO_LARGE', (length) => {
    expect(new FrameFormat(MAGIC, 3).header(length)).toEqual({ ok: false, error: { code: 'FRAME_TOO_LARGE' } });
  });

  it('accepts the largest length the prefix can carry', () => {
    expect(new FrameFormat(MAGIC, 0xffff_ffff).maxPayloadBytes).toBe(0xffff_ffff);
  });

  it.each([[[]], [[256]], [[-1]], [[1.5]], [[Number.NaN]]])('rejects the magic %j', (magic) => {
    expect(() => new FrameFormat(magic, 1)).toThrow(RangeError);
  });

  it('rejects a sparse magic', () => {
    expect(() => new FrameFormat({ length: 2, 0: 1 }, 1)).toThrow(RangeError);
  });

  it.each([-1, 1.5, 2 ** 32, Number.POSITIVE_INFINITY])('rejects the maximum %s', (max) => {
    expect(() => new FrameFormat(MAGIC, max)).toThrow(RangeError);
  });

  it('keeps its own copy of the magic', () => {
    const magic = [1, 2];
    const format = new FrameFormat(magic, 1);
    magic[0] = 9;

    expect(format.magicByteMatches(0, 1)).toBe(true);
    expect(format.magicByteMatches(0, 9)).toBe(false);
  });
});
