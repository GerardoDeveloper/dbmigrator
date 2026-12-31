// SystemClock (001 T011): devuelve el reloj del SO en milisegundos enteros UTC. El reloj se fija con los temporizadores
// falsos de Vitest: ninguna prueba lee la hora real.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SystemClock } from '@infrastructure/system/SystemClock';

describe('SystemClock', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns the system time in Unix milliseconds', () => {
    vi.setSystemTime(Date.UTC(2026, 11, 31, 23, 59, 59, 999));
    expect(new SystemClock().now()).toBe(1_798_761_599_999);
  });

  it('follows the system clock, also backwards', () => {
    const clock = new SystemClock();
    vi.setSystemTime(10_000);
    const first = clock.now();
    vi.setSystemTime(5_000);
    expect([first, clock.now()]).toStrictEqual([10_000, 5_000]);
  });
});
