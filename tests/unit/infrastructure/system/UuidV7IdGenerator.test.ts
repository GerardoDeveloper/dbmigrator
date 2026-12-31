// UuidV7IdGenerator (001 T011): identificadores tipados válidos para el dominio, con el tiempo del reloj inyectado, en
// orden estricto; un generador defectuoso lanza en vez de dejar pasar un identificador inválido.
import { describe, expect, it } from 'vitest';

import { parseIdentifier } from '@domain/value-objects/Identifier';
import { createSystemIdGenerator, UuidV7IdGenerator } from '@infrastructure/system/UuidV7IdGenerator';

import { FakeClock } from '../../../support/clock.ts';

const MANY = 1_000;

/** Los 48 bits de tiempo de un UUID canónico. */
function timestampOf(uuid: string): number {
  return Number.parseInt(uuid.replaceAll('-', '').slice(0, 12), 16);
}

describe('UuidV7IdGenerator', () => {
  it('returns the generated text once the domain accepts it', () => {
    const uuid = '017f22e2-79b0-7cc3-98c4-dc0c0c07398f';
    expect(new UuidV7IdGenerator(() => uuid).next('ChunkId')).toBe(uuid);
  });

  it.each([['not-a-uuid'], ['017f22e2-79b0-4cc3-98c4-dc0c0c07398f'], ['017F22E2-79B0-7CC3-98C4-DC0C0C07398F']])(
    'throws instead of returning an invalid identifier (%s)',
    (text) => {
      expect(() => new UuidV7IdGenerator(() => text).next('RunId')).toThrow(/RunId que no es un UUID v7 canónico/u);
    },
  );
});

describe('createSystemIdGenerator', () => {
  it('stamps the injected clock time and yields valid, strictly increasing identifiers', () => {
    const clock = new FakeClock(1_767_225_600_000);
    const ids = createSystemIdGenerator(clock);
    let previous: string = ids.next('RunId');
    expect(timestampOf(previous)).toBe(1_767_225_600_000);
    for (let index = 0; index < MANY; index += 1) {
      const current: string = ids.next('ProfileId');
      expect(parseIdentifier('ProfileId', current).ok).toBe(true);
      expect(current > previous).toBe(true);
      previous = current;
    }
    clock.advance(1);
    expect(timestampOf(ids.next('ChunkId'))).toBe(1_767_225_600_001);
  });

  it('stays ordered when the injected clock goes back', () => {
    const clock = new FakeClock(2_000);
    const ids = createSystemIdGenerator(clock);
    const ahead = ids.next('RunId');
    clock.set(1_000);
    const back = ids.next('RunId');
    expect(back > ahead).toBe(true);
    expect(timestampOf(back)).toBe(2_000);
  });

  it('propagates the RangeError of a clock out of range', () => {
    const clock = { now: (): number => -1 };
    expect(() => createSystemIdGenerator(clock).next('RunId')).toThrow(RangeError);
  });
});
