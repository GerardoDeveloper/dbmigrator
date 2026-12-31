// Lógica del hilo vigía del padre de engine (012 T005, FR-008), con dobles: compara el padre actual con el esperado al
// arrancar (el padre pudo morir antes) y en cada período, mata el proceso en el primer cambio (también si el padre
// nuevo es un subreaper y no init) y deja de comprobar. Importarlo desde un hilo que no es el vigía no arranca nada.
import { describe, expect, it } from 'vitest';

import {
  checkParent,
  PARENT_POLL_MS,
  parseWatchdogConfig,
  watchParent,
  WATCHDOG_ROLE,
  type ParentProbe,
} from '@infrastructure/system/parent-watchdog.worker';

function probe(parents: readonly number[]): { probe: ParentProbe; kills: () => number } {
  let read = 0;
  let kills = 0;
  return {
    probe: {
      currentParent: () => parents[Math.min(read++, parents.length - 1)] ?? 0,
      killProcess: () => {
        kills += 1;
      },
    },
    kills: () => kills,
  };
}

// Temporizador a mano: `tick` avanza un período; `cancelled` dice si el vigía lo cortó.
function manualTimer() {
  const state: { tick?: () => void; period?: number; cancelled: boolean } = { cancelled: false };
  return {
    timer: (periodMs: number, tick: () => void) => {
      state.period = periodMs;
      state.tick = tick;
      return () => {
        state.cancelled = true;
      };
    },
    state,
  };
}

describe('checkParent', () => {
  it('keeps the process while the parent is the expected one', () => {
    const { probe: p, kills } = probe([100]);
    expect(checkParent(100, p)).toBe(true);
    expect(kills()).toBe(0);
  });

  it.each([
    ['init', 1],
    ['a subreaper', 777],
  ])('kills the process when the parent becomes %s', (_case, parent) => {
    const { probe: p, kills } = probe([parent]);
    expect(checkParent(100, p)).toBe(false);
    expect(kills()).toBe(1);
  });
});

describe('watchParent', () => {
  it('kills at once, without a timer, if the parent already changed before the thread started', () => {
    const { probe: p, kills } = probe([1]);
    const { timer, state } = manualTimer();
    watchParent({ parentPid: 100, pollMs: PARENT_POLL_MS }, p, timer);

    expect(kills()).toBe(1);
    expect(state.tick).toBeUndefined();
  });

  it('polls every period and kills once on the first change, then stops polling', () => {
    const { probe: p, kills } = probe([100, 100, 100, 1]);
    const { timer, state } = manualTimer();
    watchParent({ parentPid: 100, pollMs: PARENT_POLL_MS }, p, timer);
    state.tick?.();
    state.tick?.();
    expect(kills()).toBe(0);
    expect(state.cancelled).toBe(false);
    state.tick?.();

    expect(kills()).toBe(1);
    expect(state.cancelled).toBe(true);
    expect(state.period).toBe(PARENT_POLL_MS);
  });

  it('polls well within the 2 s of FR-008', () => {
    expect(PARENT_POLL_MS).toBeGreaterThan(0);
    expect(PARENT_POLL_MS).toBeLessThanOrEqual(500);
  });
});

describe('parseWatchdogConfig', () => {
  it('accepts positive integers', () => {
    expect(parseWatchdogConfig({ role: WATCHDOG_ROLE, parentPid: 7, pollMs: 250 })).toEqual({
      parentPid: 7,
      pollMs: 250,
    });
  });

  it.each([
    ['null', null],
    ['a number', 7],
    ['no pid', { pollMs: 250 }],
    ['NaN pid', { parentPid: Number.NaN, pollMs: 250 }],
    ['zero pid', { parentPid: 0, pollMs: 250 }],
    ['fractional period', { parentPid: 7, pollMs: 0.5 }],
    ['string pid', { parentPid: '7', pollMs: 250 }],
  ])('rejects %s', (_case, data) => {
    expect(parseWatchdogConfig(data)).toBeUndefined();
  });
});
