// Prueba de escala con código asincrónico (015 T036a (b), FR-045): una corrida async se mide entera, esperando su
// promesa; una corrida sincrónica que deja trabajo asincrónico sin esperar falla en vez de medir solo hasta el primer
// await, que es cómo una O(n²) pasaría por O(n).
import { describe, expect, it } from 'vitest';

import { assertScale, measureScale, MIN_SCALE_SIZE, type OperationCounter } from '../../support/scale.ts';

const nextTurn = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

describe('scale test with an asynchronous run', () => {
  it('rejects an O(n²) async run that compares after an await', async () => {
    const quadratic = async (n: number, counter: OperationCounter): Promise<void> => {
      counter.tick(n);
      await nextTurn();
      for (let i = 0; i < n; i++) {
        counter.tick(n);
      }
    };

    await expect(assertScale({ size: MIN_SCALE_SIZE, growth: 'linear', run: quadratic })).rejects.toThrow(
      /Crece más que linear: .*tope ×12/u,
    );
  });

  it('measures the small run before starting the large one', async () => {
    const sizes: number[] = [];
    const run = async (n: number, counter: OperationCounter): Promise<void> => {
      sizes.push(n);
      await nextTurn();
      sizes.push(-n);
      counter.tick(n);
    };

    await expect(measureScale({ size: MIN_SCALE_SIZE, growth: 'linear', run })).resolves.toEqual({
      small: 1000,
      large: 10_000,
      ratio: 10,
      limit: 12,
    });
    expect(sizes).toEqual([1000, -1000, 10_000, -10_000]);
  });

  it('rejects an async run that counts nothing', async () => {
    const empty = async (): Promise<void> => {
      await nextTurn();
    };

    await expect(measureScale({ size: MIN_SCALE_SIZE, growth: 'linear', run: empty })).rejects.toThrow(
      /no contó ninguna operación con n = 1000/u,
    );
  });
});

describe('scale test with a synchronous run', () => {
  it('fails when the run leaves a pending promise behind', async () => {
    let pending: Promise<void> = Promise.resolve();

    expect(() =>
      measureScale({
        size: MIN_SCALE_SIZE,
        growth: 'linear',
        run: (n, counter) => {
          counter.tick(n);
          pending = Promise.resolve().then(() => {
            counter.tick(n);
          });
        },
      }),
    ).toThrow(/con n = 1000 dejó trabajo asincrónico sin esperar/u);
    await pending;
  });

  it('accepts a run that only creates promises that are already settled', () => {
    const run = (n: number, counter: OperationCounter): undefined => {
      void Promise.resolve(n);
      counter.tick(n);
      return undefined;
    };

    expect(assertScale({ size: MIN_SCALE_SIZE, growth: 'linear', run }).ratio).toBe(10);
  });
});
