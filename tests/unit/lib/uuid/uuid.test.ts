// Generador de UUID v7 (001 T011, RFC 9562): forma, versión, variante, tiempo de 48 bits, orden estricto dentro del
// mismo milisegundo, reloj que retrocede, contador agotado y reloj fuera de rango. Reloj y aleatoriedad son dobles
// deterministas: ninguna prueba depende del reloj real.
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { createUuidV7Generator, type UuidV7Generator } from '@lib/uuid';

import { PROPERTY_PARAMS } from '../../../support/property.ts';

const CANONICAL_V7 = /^[\da-f]{8}-[\da-f]{4}-7[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/u;
const MAX_TIMESTAMP = 2 ** 48 - 1;
const RANDOM_BYTES = 10;

/** Reloj de prueba que devuelve los valores de `times` en orden y repite el último. */
function scriptedClock(times: readonly number[]): () => number {
  let index = 0;
  return () => {
    const time = times[Math.min(index, times.length - 1)] ?? 0;
    index += 1;
    return time;
  };
}

/** Aleatoriedad de prueba que llena siempre con el mismo byte. */
function constantRandom(byte: number): (target: Uint8Array) => void {
  return (target) => {
    target.fill(byte);
  };
}

/** Generador con un reloj de guion y bytes aleatorios constantes. */
function generator(times: readonly number[], byte = 0): UuidV7Generator {
  return createUuidV7Generator({ now: scriptedClock(times), fillRandom: constantRandom(byte) });
}

/** Los 48 bits de tiempo de un UUID canónico. */
function timestampOf(uuid: string): number {
  return Number.parseInt(uuid.replaceAll('-', '').slice(0, 12), 16);
}

/** Los 42 bits del contador: los 12 de rand_a y los 30 altos de rand_b. */
function counterOf(uuid: string): bigint {
  const bits = BigInt(`0x${uuid.replaceAll('-', '')}`);
  const randA = (bits >> 64n) & 0xfffn;
  const randBTop = (bits >> 32n) & 0x3fff_ffffn;
  return (randA << 30n) | randBTop;
}

describe('createUuidV7Generator', () => {
  it('writes version 7, variant 10 and the canonical lower-case form', () => {
    const uuid = generator([1_700_000_000_000], 0xff)();
    expect(uuid).toMatch(CANONICAL_V7);
    expect(uuid).toBe('018bcfe5-6800-7fff-bfff-ffffffffffff');
  });

  it('encodes the whole 48-bit time range, zero padded', () => {
    expect(generator([0])()).toBe('00000000-0000-7000-8000-000000000000');
    expect(generator([MAX_TIMESTAMP])()).toBe('ffffffff-ffff-7000-8000-000000000000');
  });

  it('puts the clock milliseconds in the first 48 bits', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 0, max: MAX_TIMESTAMP }), fc.integer({ min: 0, max: 255 }), (ms, byte) => {
        const uuid = generator([ms], byte)();
        expect(uuid).toMatch(CANONICAL_V7);
        expect(timestampOf(uuid)).toBe(ms);
      }),
      PROPERTY_PARAMS,
    );
  });

  it('seeds the counter with 42 random bits and keeps 32 more at the end', () => {
    const bytes = [0xfe, 0x01, 0x02, 0x03, 0x04, 0x05, 0xa1, 0xb2, 0xc3, 0xd4];
    const next = createUuidV7Generator({
      now: () => 0,
      fillRandom: (target) => {
        target.set(bytes);
      },
    });
    const uuid = next();
    // Contador = 2 bits bajos de 0xfe y los 5 bytes siguientes: 0b10_00000001_00000010_00000011_00000100_00000101.
    expect(counterOf(uuid)).toBe(0x2_01_02_03_04_05n);
    expect(uuid.endsWith('a1b2c3d4')).toBe(true);
  });

  it('asks for exactly 10 random bytes per UUID and reuses the buffer', () => {
    const buffers: Uint8Array[] = [];
    const next = createUuidV7Generator({ now: () => 5, fillRandom: (target) => buffers.push(target) });
    next();
    next();
    expect(buffers).toHaveLength(2);
    expect(buffers[0]).toHaveLength(RANDOM_BYTES);
    expect(buffers[1]).toBe(buffers[0]);
  });

  it('adds 1 to the counter within the same millisecond', () => {
    const next = generator([42], 0x00);
    const first = next();
    const second = next();
    expect(timestampOf(second)).toBe(42);
    expect(counterOf(second)).toBe(counterOf(first) + 1n);
    expect(second > first).toBe(true);
  });

  it('keeps the last millisecond and stays ordered when the clock goes back', () => {
    const next = generator([1_000, 400, 999], 0x10);
    const ahead = next();
    const back = next();
    const stillBack = next();
    expect(timestampOf(back)).toBe(1_000);
    expect(timestampOf(stillBack)).toBe(1_000);
    expect(counterOf(back)).toBe(counterOf(ahead) + 1n);
    expect(ahead < back && back < stillBack).toBe(true);
  });

  it('reseeds the counter on a new millisecond', () => {
    let byte = 0x00;
    const next = createUuidV7Generator({
      now: scriptedClock([7, 7, 8]),
      fillRandom: (target) => {
        target.fill(byte);
      },
    });
    next();
    next();
    byte = 0x01;
    const later = next();
    expect(timestampOf(later)).toBe(8);
    expect(counterOf(later)).toBe(0x1_01_01_01_01_01n);
  });

  it('moves to the next millisecond when the counter is exhausted', () => {
    // Con todos los bytes en 0xff el contador arranca en su máximo: el UUID siguiente ya no entra en el milisegundo.
    const next = generator([3_000], 0xff);
    const full = next();
    const overflow = next();
    expect(counterOf(full)).toBe(2n ** 42n - 1n);
    expect(timestampOf(overflow)).toBe(3_001);
    expect(counterOf(overflow)).toBe(2n ** 42n - 1n);
    expect(overflow > full).toBe(true);
  });

  it('fails when the counter is exhausted in the last representable millisecond', () => {
    const next = generator([MAX_TIMESTAMP], 0xff);
    next();
    expect(() => next()).toThrow(RangeError);
  });

  it.each([
    ['negative', -1],
    ['fractional', 1.5],
    ['beyond 48 bits', MAX_TIMESTAMP + 1],
    ['NaN', Number.NaN],
    ['infinite', Number.POSITIVE_INFINITY],
  ])('rejects a %s clock reading', (_label, time) => {
    expect(() => generator([time])()).toThrow(/fuera de 0\.\.2\^48-1/u);
  });

  it('does not consume randomness when the clock reading is rejected', () => {
    let calls = 0;
    const next = createUuidV7Generator({ now: () => -1, fillRandom: () => (calls += 1) });
    expect(() => next()).toThrow(RangeError);
    expect(calls).toBe(0);
  });

  it('yields strictly increasing UUIDs for any clock sequence, also as text', async () => {
    const times = fc.array(fc.integer({ min: 0, max: 2 ** 20 }), { minLength: 2, maxLength: 200 });
    const bytes = fc.uint8Array({ minLength: RANDOM_BYTES, maxLength: RANDOM_BYTES });
    await fc.assert(
      fc.property(times, fc.array(bytes, { minLength: 1, maxLength: 8 }), (clock, randomness) => {
        let call = 0;
        const next = createUuidV7Generator({
          now: scriptedClock(clock),
          fillRandom: (target) => {
            target.set(randomness[call % randomness.length] ?? new Uint8Array(RANDOM_BYTES));
            call += 1;
          },
        });
        let previous = next();
        for (let index = 1; index < clock.length; index += 1) {
          const current = next();
          expect(current).toMatch(CANONICAL_V7);
          expect(current > previous).toBe(true);
          expect(timestampOf(current)).toBeGreaterThanOrEqual(clock[index] ?? 0);
          previous = current;
        }
      }),
      PROPERTY_PARAMS,
    );
  });

  it('keeps independent state per generator', () => {
    const first = generator([9], 0x00);
    const second = generator([9], 0x00);
    first();
    expect(first()).not.toBe(second());
  });
});
