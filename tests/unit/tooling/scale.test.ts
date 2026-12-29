// Prueba de escala (015 T036a (b)): el patrón de tests/support/scale.ts con su ejemplo. Una función O(n²) declarada
// O(n) falla y la corregida pasa; un orden O(n log n) pasa con su tope y no con el de O(n); y una medición que no
// cuenta nada, o con N chico, no se acepta como prueba.
import { describe, expect, it } from 'vitest';

import { uniqueBy, uniqueByScan } from '../../fixtures/scale/unique-by.ts';
import {
  assertScale,
  countCalls,
  GROWTH_LIMITS,
  measureScale,
  MIN_SCALE_SIZE,
  OperationCounter,
  type ScaleCase,
} from '../../support/scale.ts';

// Claves todas distintas: el peor caso de la búsqueda lineal.
const distinctItems = (n: number): string[] => Array.from({ length: n }, (_, i) => `k${String(i)}`);

// Generador congruencial con semilla fija: la misma entrada en cada corrida, sin Math.random.
function seededNumbers(n: number): number[] {
  let state = 12_345;
  return Array.from({ length: n }, () => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    return state;
  });
}

// Ordena con un comparador que cuenta: Array.prototype.sort hace O(n log n) comparaciones.
const sortCase = (growth: ScaleCase['growth']): ScaleCase => ({
  size: MIN_SCALE_SIZE,
  growth,
  run: (n, counter) => {
    seededNumbers(n).sort(countCalls((a: number, b: number) => a - b, counter));
  },
});

describe('scale test example', () => {
  it('rejects an O(n²) function declared O(n)', () => {
    const quadratic: ScaleCase = {
      size: MIN_SCALE_SIZE,
      growth: 'linear',
      run: (n, counter) => {
        uniqueByScan(
          distinctItems(n),
          countCalls((item: string) => item, counter),
        );
      },
    };

    expect(() => assertScale(quadratic)).toThrow(/Crece más que linear: .*tope ×12/u);
  });

  it('accepts the corrected O(n) function', () => {
    const linear: ScaleCase = {
      size: MIN_SCALE_SIZE,
      growth: 'linear',
      run: (n, counter) => {
        uniqueBy(
          distinctItems(n),
          countCalls((item: string) => item, counter),
        );
      },
    };

    expect(assertScale(linear)).toEqual({ small: 1000, large: 10_000, ratio: 10, limit: 12 });
  });

  it('keeps both versions equivalent', () => {
    const items = ['a', 'b', 'a', 'c', 'b'];

    expect(uniqueByScan(items, (item) => item)).toEqual(['a', 'b', 'c']);
    expect(uniqueBy(items, (item) => item)).toEqual(uniqueByScan(items, (item) => item));
  });

  it('accepts O(n log n) with its own limit and rejects it against the O(n) limit', () => {
    const measurement = assertScale(sortCase('linearithmic'));

    expect(measurement.ratio).toBeGreaterThan(GROWTH_LIMITS.linear);
    expect(measurement.ratio).toBeLessThanOrEqual(GROWTH_LIMITS.linearithmic);
    expect(() => assertScale(sortCase('linear'))).toThrow(/Crece más que linear/u);
  });

  it('accepts a function that grows less than declared', () => {
    const constant: ScaleCase = {
      size: MIN_SCALE_SIZE,
      growth: 'linear',
      run: (_n, counter) => {
        counter.tick();
      },
    };

    expect(assertScale(constant).ratio).toBe(1);
  });
});

describe('scale test guards', () => {
  const linearRun: ScaleCase['run'] = (n, counter) => {
    counter.tick(n);
  };

  it.each([999, 0, -1000, 1000.5, Number.NaN, Number.MAX_SAFE_INTEGER])('rejects N = %s', (size) => {
    expect(() => measureScale({ size, growth: 'linear', run: linearRun })).toThrow(RangeError);
  });

  it('accepts the minimum N', () => {
    expect(measureScale({ size: MIN_SCALE_SIZE, growth: 'linear', run: linearRun }).ratio).toBe(10);
  });

  it('fails when nothing was counted', () => {
    expect(() => measureScale({ size: MIN_SCALE_SIZE, growth: 'linear', run: () => undefined })).toThrow(
      /no contó ninguna operación con n = 1000: no midió nada/u,
    );
  });

  it('fails when only the large run counted', () => {
    const onlyLarge: ScaleCase['run'] = (n, counter) => {
      counter.tick(n > MIN_SCALE_SIZE ? n : 0);
    };

    expect(() => measureScale({ size: MIN_SCALE_SIZE, growth: 'linear', run: onlyLarge })).toThrow(/no midió nada/u);
  });

  it('fails when only the small run counted', () => {
    const onlySmall: ScaleCase['run'] = (n, counter) => {
      counter.tick(n > MIN_SCALE_SIZE ? 0 : n);
    };

    expect(() => measureScale({ size: MIN_SCALE_SIZE, growth: 'linear', run: onlySmall })).toThrow(
      /con n = 10000: no midió nada/u,
    );
  });

  it('uses a fresh counter on each run', () => {
    const sizes: number[] = [];
    const run: ScaleCase['run'] = (n, counter) => {
      sizes.push(counter.total);
      counter.tick(n);
    };

    measureScale({ size: MIN_SCALE_SIZE, growth: 'linear', run });

    expect(sizes).toEqual([0, 0]);
  });

  it('rejects a negative or fractional tick', () => {
    const counter = new OperationCounter();

    expect(() => {
      counter.tick(-1);
    }).toThrow(RangeError);
    expect(() => {
      counter.tick(0.5);
    }).toThrow(RangeError);
    expect(counter.total).toBe(0);
  });

  it('counts one operation per call of a counted function and keeps its result', () => {
    const counter = new OperationCounter();
    const double = countCalls((x: number) => x * 2, counter);

    expect([double(1), double(2)]).toEqual([2, 4]);
    expect(counter.total).toBe(2);
  });

  it('allows exactly the limit', () => {
    // 1.000 operaciones con N y 12.000 con 10·N: ×12, el tope de O(n).
    const atLimit: ScaleCase['run'] = (n, counter) => {
      counter.tick(n > MIN_SCALE_SIZE ? 12_000 : 1000);
    };

    expect(assertScale({ size: MIN_SCALE_SIZE, growth: 'linear', run: atLimit }).ratio).toBe(12);
    expect(() =>
      assertScale({
        size: MIN_SCALE_SIZE,
        growth: 'linear',
        run: (n, c) => {
          c.tick(n > MIN_SCALE_SIZE ? 12_001 : 1000);
        },
      }),
    ).toThrow(/×12\.0, tope ×12/u);
  });
});
