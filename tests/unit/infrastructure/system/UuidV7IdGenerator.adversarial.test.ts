// Ataque al IdGenerator de producción (001 T011): Stryker mostró que si createSystemIdGenerator deja de pedirle bytes a
// node:crypto, todas las pruebas siguen en verde y los UUID salen con contador y rand_b en cero (dos procesos con el
// mismo reloj darían el mismo identificador). Para que sea determinista, node:crypto se reemplaza por un doble que
// llena con bytes fijos y cuenta las llamadas; nunca se usa la aleatoriedad real.
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createSystemIdGenerator } from '@infrastructure/system/UuidV7IdGenerator';

import { FakeClock } from '../../../support/clock.ts';

const RANDOM_BYTES = 10;
// Bytes fijos del doble: el contador sale de los 6 primeros (42 bits) y rand_b termina con los 4 últimos.
const FIXED_BYTES = [0x01, 0x23, 0x45, 0x67, 0x89, 0xab, 0xde, 0xad, 0xbe, 0xef] as const;

const crypto = vi.hoisted(() => ({ calls: 0, sizes: [] as number[] }));

vi.mock('node:crypto', async (importOriginal) => {
  const original = await importOriginal<typeof import('node:crypto')>();
  return {
    ...original,
    randomFillSync: (target: Uint8Array) => {
      crypto.calls += 1;
      crypto.sizes.push(target.length);
      target.set(FIXED_BYTES);
      return target;
    },
  };
});

describe('createSystemIdGenerator (adversarial)', () => {
  beforeEach(() => {
    crypto.calls = 0;
    crypto.sizes.length = 0;
  });

  it('fills the counter seed and rand_b from node:crypto randomFillSync', () => {
    const id = createSystemIdGenerator(new FakeClock(0)).next('RunId');
    // Contador = 0x123 (10 bits bajos de 0x0123) · 2^32 + 0x456789ab: rand_a = 0x48d, rand_b alto = 0x0567, 0x89ab.
    expect(id).toBe('00000000-0000-748d-8567-89abdeadbeef');
    expect(crypto.calls).toBe(1);
    expect(crypto.sizes).toStrictEqual([RANDOM_BYTES]);
  });

  it('asks node:crypto for fresh bytes on every identifier, also within the same millisecond', () => {
    const ids = createSystemIdGenerator(new FakeClock(1_767_225_600_000));
    for (let index = 0; index < 5; index += 1) {
      ids.next('ChunkId');
    }
    expect(crypto.calls).toBe(5);
  });
});
