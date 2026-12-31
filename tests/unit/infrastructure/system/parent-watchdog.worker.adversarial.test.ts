// test-breaker de 012 T005: invariantes del vigía con dobles y fast-check (semilla fija). Para toda secuencia de padres
// observados: mata como mucho una vez, mata si y solo si alguna lectura difiere del esperado, deja de leer después de
// matar y corta el temporizador. Y el `workerData` sólo pasa con enteros seguros positivos.
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { parseWatchdogConfig, watchParent, type ParentProbe } from '@infrastructure/system/parent-watchdog.worker';

const SEED = 0x012_7005;

describe('watchParent invariants', () => {
  it('kills once iff some reading differs, and stops reading and ticking after the kill', async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 4_194_304 }),
        fc.array(fc.boolean(), { minLength: 1, maxLength: 40 }),
        (expected, same) => {
          let reads = 0;
          let kills = 0;
          let readsAtKill = -1;
          const probe: ParentProbe = {
            currentParent: () => {
              const value = (same[reads] ?? true) ? expected : expected + 1;
              reads += 1;
              return value;
            },
            killProcess: () => {
              kills += 1;
              readsAtKill = reads;
            },
          };
          let tick: (() => void) | undefined;
          const timer = { cancelled: false };
          watchParent({ parentPid: expected, pollMs: 250 }, probe, (_period, onTick) => {
            tick = onTick;
            return () => {
              timer.cancelled = true;
            };
          });
          // Ticks de más: el vigía cortado no tendría que volver a leer.
          for (let i = 0; i < same.length + 3 && !timer.cancelled; i += 1) tick?.();
          const differs = same.includes(false);
          if (kills !== (differs ? 1 : 0)) return false;
          if (differs && reads !== readsAtKill) return false;
          // Si mató en la primera lectura no hay temporizador; si mató en un tic, lo cortó.
          return !differs || readsAtKill === 1 || timer.cancelled;
        },
      ),
      { seed: SEED, numRuns: 500 },
    );
  });
});

describe('parseWatchdogConfig', () => {
  it.each([
    ['zero', { parentPid: 0, pollMs: 250 }],
    ['negative', { parentPid: -1, pollMs: 250 }],
    ['minus zero', { parentPid: -0, pollMs: 250 }],
    ['fraction', { parentPid: 1.5, pollMs: 250 }],
    ['NaN', { parentPid: Number.NaN, pollMs: 250 }],
    ['Infinity', { parentPid: Number.POSITIVE_INFINITY, pollMs: 250 }],
    ['2^53', { parentPid: 2 ** 53, pollMs: 250 }],
    ['string pid', { parentPid: '42', pollMs: 250 }],
    ['bigint pid', { parentPid: 42n, pollMs: 250 }],
    ['zero period', { parentPid: 42, pollMs: 0 }],
    ['missing period', { parentPid: 42 }],
    ['null', null],
    ['undefined', undefined],
    ['role only', 'dbm-parent-watchdog'],
  ])('rejects %s', (_case, data) => {
    expect(parseWatchdogConfig(data)).toBeUndefined();
  });

  it('never accepts a period that setInterval would clamp to 1 ms (more than 2^31 - 1 ms)', () => {
    // Node convierte un período > 2147483647 en 1 ms: el vigía leería ppid sin pausa y gastaría un núcleo entero.
    expect(parseWatchdogConfig({ parentPid: 42, pollMs: 2 ** 31 })).toBeUndefined();
  });
});
