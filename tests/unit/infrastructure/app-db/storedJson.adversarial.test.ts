// Segunda ronda adversarial de la serialización de la App DB (001 T042, §14, FR-017): lo que se acepta se lee igual.
// Ataca la ida y vuelta con valores que cambian entre lecturas, `toJSON`, claves numéricas, `__proto__`, esquemas
// que agregan o quitan claves, y mide la escala de `sameJson` contando operaciones con espías (N y 10·N, sin reloj).
import * as fc from 'fast-check';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { encodeStoredJson, sameJson } from '@infrastructure/app-db/storedJson';

import { PROPERTY_PARAMS } from '../../../support/property.ts';
import { assertScale, MIN_SCALE_SIZE, type OperationCounter } from '../../../support/scale.ts';

const ANY = z.unknown();
const LARGE_ARRAY = 200_000;

afterEach(() => {
  vi.restoreAllMocks();
});

/** Lee lo guardado como lo haría el Repository: JSON.parse y el mismo esquema. */
function reread<T>(schema: z.ZodType<T>, text: string): unknown {
  const parsed = schema.safeParse(JSON.parse(text));
  if (!parsed.success) throw new Error('stored text does not pass its own schema');
  return parsed.data;
}

describe('encodeStoredJson round trip', () => {
  it('reads back what it accepts, for any JSON value and a permissive schema (property)', async () => {
    await fc.assert(
      fc.property(fc.jsonValue(), (value) => {
        const text = encodeStoredJson(ANY, value);
        // Invariante: si lo acepta, la lectura da el mismo valor JSON.
        return text === undefined || sameJson(value, reread(ANY, text));
      }),
      PROPERTY_PARAMS,
    );
  });

  it('never throws, whatever the value (fuzz with anything)', async () => {
    await fc.assert(
      fc.property(fc.anything({ withBigInt: true, withDate: true, withMap: true, withSet: true }), (value) => {
        const text = encodeStoredJson(ANY, value);
        return text === undefined || sameJson(value, reread(ANY, text));
      }),
      PROPERTY_PARAMS,
    );
  });

  it('keeps numeric keys whatever order they came in', () => {
    const value = { b: 1, 10: 'ten', 2: 'two', '-1': 'minus', '4294967295': 'not an index' };
    const text = encodeStoredJson(ANY, value);

    expect(text).toBeDefined();
    expect(reread(ANY, text ?? 'null')).toEqual(value);
  });

  it('refuses a getter that changes between reads instead of storing a value the caller never saw twice', () => {
    let reads = 0;
    const value = {
      get a(): number {
        reads += 1;
        return reads;
      },
    };

    expect(encodeStoredJson(z.object({ a: z.number() }), value)).toBeUndefined();
  });

  it.each([
    ['an own toJSON that changes the text', { a: 1, toJSON: () => ({ a: 2 }) }],
    ['an array with its own toJSON', Object.assign([1, 2], { toJSON: () => [3] })],
  ])('refuses %s', (_case, value) => {
    expect(encodeStoredJson(z.looseObject({ a: z.number() }).or(z.array(z.number())), value)).toBeUndefined();
  });

  it('does not pollute Object.prototype with a __proto__ key, and reads it back or refuses it', () => {
    const value: unknown = JSON.parse('{"__proto__": {"polluted": 1}, "a": 1}');
    const text = encodeStoredJson(z.record(z.string(), z.unknown()), value);

    expect(Reflect.get(Object.prototype, 'polluted')).toBeUndefined();
    expect(text === undefined || sameJson(value, JSON.parse(text))).toBe(true);
  });

  it('refuses a value whose schema adds a field on the way out', () => {
    const withCopy = z.object({ a: z.string() }).transform((object) => ({ ...object, b: object.a }));

    expect(encodeStoredJson(withCopy, { a: 'x' })).toBeUndefined();
  });

  const realDrafts: readonly (readonly [string, z.ZodType, unknown])[] = [
    ['an absent optional', z.object({ a: z.string().optional() }), {}],
    ['a nullable that is null', z.object({ a: z.string().nullable() }), { a: null }],
    [
      'a discriminated union',
      z.discriminatedUnion('kind', [
        z.object({ kind: z.literal('table'), name: z.string() }),
        z.object({ kind: z.literal('view'), sql: z.string() }),
      ]),
      { kind: 'view', sql: 'SELECT 1' },
    ],
    ['an array of 200k numbers', z.array(z.number()), Array.from({ length: LARGE_ARRAY }, (_, index) => index)],
    ['a record with Unicode keys', z.record(z.string(), z.number()), { 'e\u0301': 1, '\u202e': 2, '😀': 3, '\0': 4 }],
  ];

  it.each(realDrafts)('accepts %s from a real draft', (_case, schema, value) => {
    const text = encodeStoredJson(schema, value);

    expect(text).toBeDefined();
    expect(reread(schema, text ?? 'null')).toEqual(value);
  });
});

/** Arma un valor JSON de unos `n` nodos con la forma pedida. */
function shaped(shape: 'wide object' | 'wide array' | 'deep' | 'same keys', n: number): unknown {
  if (shape === 'wide array') return Array.from({ length: n }, (_, index) => index);
  if (shape === 'wide object')
    return Object.fromEntries(Array.from({ length: n }, (_, index) => [`k${String(index)}`, index]));
  if (shape === 'same keys') return Array.from({ length: n / 2 }, () => ({ same: 1 }));
  let value: unknown = 0;
  for (let depth = 0; depth < n; depth += 1) value = { same: value };
  return value;
}

describe('sameJson scale', () => {
  it.each(['wide object', 'wide array', 'deep', 'same keys'] as const)(
    'does work linear in the nodes for a %s (N and 10·N)',
    (shape) => {
      const measurement = assertScale({
        size: MIN_SCALE_SIZE,
        growth: 'linear',
        run: (n: number, counter: OperationCounter) => {
          const left = shaped(shape, n);
          const right = shaped(shape, n);
          // Espías que dejan pasar la llamada: cada clave listada y cada par encolado cuenta una operación.
          const ownKeys = vi.spyOn(Reflect, 'ownKeys');
          const keys = vi.spyOn(Object, 'keys');
          const push = vi.spyOn(Array.prototype, 'push');
          const same = sameJson(left, right);
          for (const result of ownKeys.mock.results)
            counter.tick(Array.isArray(result.value) ? result.value.length : 1);
          for (const result of keys.mock.results) counter.tick(Array.isArray(result.value) ? result.value.length : 1);
          counter.tick(push.mock.calls.length);
          vi.restoreAllMocks();
          if (!same) throw new Error('equal values compared as different');
          return undefined;
        },
      });

      expect(measurement.ratio).toBeLessThanOrEqual(measurement.limit);
    },
  );
});
