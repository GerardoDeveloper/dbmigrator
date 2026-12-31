// Dobles de prueba de 001 T011: FakeClock solo cambia cuando la prueba lo pide y SequentialIdGenerator da UUID v7
// válidos, previsibles y en orden estricto.
import { describe, expect, it } from 'vitest';

import { parseIdentifier } from '@domain/value-objects/Identifier';

import { FakeClock } from '../../support/clock.ts';
import { SequentialIdGenerator } from '../../support/ids.ts';

describe('FakeClock', () => {
  it('starts at zero or at the given time and only moves when asked', () => {
    expect(new FakeClock().now()).toBe(0);
    const clock = new FakeClock(100);
    expect([clock.now(), clock.now()]).toStrictEqual([100, 100]);
    clock.advance(5);
    expect(clock.now()).toBe(105);
    clock.set(7);
    expect(clock.now()).toBe(7);
  });

  it.each([[-1], [1.5], [Number.NaN], [Number.MAX_SAFE_INTEGER + 1]])('rejects %s milliseconds', (ms) => {
    const clock = new FakeClock(10);
    expect(() => new FakeClock(ms)).toThrow(RangeError);
    expect(() => {
      clock.advance(ms);
    }).toThrow(RangeError);
    expect(() => {
      clock.set(ms);
    }).toThrow(RangeError);
    expect(clock.now()).toBe(10);
  });
});

describe('SequentialIdGenerator', () => {
  it('numbers identifiers from 1 across every type', () => {
    const ids = new SequentialIdGenerator();
    expect(ids.next('RunId')).toBe('00000000-0000-7000-8000-000000000001');
    expect(ids.next('ChunkId')).toBe('00000000-0000-7000-8000-000000000002');
    expect(ids.next('ProfileId')).toBe('00000000-0000-7000-8000-000000000003');
  });

  it('yields valid identifiers in strict order', () => {
    const ids = new SequentialIdGenerator();
    let previous = ids.next('RunId');
    for (let index = 0; index < 300; index += 1) {
      const current = ids.next('RunId');
      expect(parseIdentifier('RunId', current).ok).toBe(true);
      expect(current > previous).toBe(true);
      previous = current;
    }
  });
});
