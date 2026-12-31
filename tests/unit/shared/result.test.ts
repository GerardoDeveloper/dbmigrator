// Result<T,E> (001 T010): forma exacta de ok()/err(), estrechamiento por el discriminante y asignabilidad a cualquier
// Result del mismo T o E. Propiedad: ok() y err() conservan el valor tal cual, sin copiarlo ni transformarlo.
import * as fc from 'fast-check';
import { describe, expect, expectTypeOf, it } from 'vitest';

import { err, ok, type Result } from '@shared/result';

import { PROPERTY_PARAMS } from '../../support/property.ts';

/** Divide dos enteros y rechaza el divisor cero: un caso de error esperado típico. */
function divide(dividend: bigint, divisor: bigint): Result<bigint, 'DIVISION_BY_ZERO'> {
  return divisor === 0n ? err('DIVISION_BY_ZERO') : ok(dividend / divisor);
}

describe('ok', () => {
  it('builds a success with exactly ok and value', () => {
    expect(ok(42)).toStrictEqual({ ok: true, value: 42 });
  });

  it('keeps undefined as the value of a void result', () => {
    const done: Result<void, string> = ok(undefined);
    expect(done).toStrictEqual({ ok: true, value: undefined });
  });

  it('keeps the very same reference', async () => {
    await fc.assert(
      fc.property(fc.anything(), (value) => {
        const result = ok(value);
        expect(result.ok).toBe(true);
        expect(result.ok && result.value).toBe(value);
      }),
      PROPERTY_PARAMS,
    );
  });
});

describe('err', () => {
  it('builds a failure with exactly ok and error', () => {
    expect(err('BOOM')).toStrictEqual({ ok: false, error: 'BOOM' });
  });

  it('keeps the very same error reference', async () => {
    await fc.assert(
      fc.property(fc.anything(), (error) => {
        const result = err(error);
        expect(result.ok).toBe(false);
        expect(!result.ok && result.error).toBe(error);
      }),
      PROPERTY_PARAMS,
    );
  });
});

describe('Result', () => {
  it('narrows to value on success and to error on failure', () => {
    const success = divide(7n, 2n);
    const failure = divide(7n, 0n);
    expect(success.ok ? success.value : success.error).toBe(3n);
    expect(failure.ok ? failure.value : failure.error).toBe('DIVISION_BY_ZERO');
  });

  it('types ok() and err() so they fit any Result with the same T or E', () => {
    expectTypeOf(ok(1)).toEqualTypeOf<Result<number, never>>();
    expectTypeOf(err('E')).toEqualTypeOf<Result<never, string>>();
    expectTypeOf(ok(1)).toExtend<Result<number, Error>>();
    expectTypeOf(err(new Error('E'))).toExtend<Result<string, Error>>();
  });

  it('is read-only', () => {
    // Nunca se llama: solo comprueba en compilación que el discriminante no se puede reasignar.
    const mutate = (result: Result<number, string>): void => {
      // @ts-expect-error: un Result no se muta después de construido.
      result.ok = false;
    };
    expectTypeOf(mutate).parameter(0).toEqualTypeOf<Result<number, string>>();
  });
});
