// Serialización de la App DB (001 T042, §14, FR-017): lo que se acepta se lee igual. `sameJson` distingue lo que JSON
// no conserva; `encodeStoredJson` rechaza todo valor cuya ida y vuelta por el esquema y por JSON no lo devuelve igual.
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { encodeStoredJson, sameJson } from '@infrastructure/app-db/storedJson';
import { isStorableText, storedNow } from '@infrastructure/app-db/storedRows';

import { PROPERTY_PARAMS } from '../../../support/property.ts';

// Nivel de anidamiento que agota la pila de una comparación recursiva.
const DEEP_NESTING = 100_000;
const holey: unknown[] = [];
holey[1] = 1;

/** Clase cualquiera: sus instancias no son objetos planos. */
class Thing {
  readonly kind = 'thing';
}

describe('sameJson', () => {
  it.each([
    ['equal nested values', { a: [1, 'x', null, true, { b: [] }] }, { a: [1, 'x', null, true, { b: [] }] }, true],
    ['-0 against 0', -0, 0, false],
    ['a Date against its ISO text', new Date(0), '1970-01-01T00:00:00.000Z', false],
    ['two Dates', new Date(0), new Date(0), false],
    ['an undefined field against a missing one', { a: undefined }, {}, false],
    ['a hole against null', holey, [null, 1], false],
    ['an array with an extra property', Object.assign([1], { x: 1 }), [1], false],
    ['a symbol key', { [Symbol('s')]: 1 }, {}, false],
    ['an object without prototype', Object.create(null) as object, {}, true],
    ['a class instance', new Thing(), { kind: 'thing' }, false],
    ['NaN', Number.NaN, Number.NaN, false],
    ['an array against an object', [], {}, false],
    ['different key sets', { a: 1 }, { b: 1 }, false],
  ])('compares %s', (...[, left, right, same]) => {
    expect(sameJson(left, right)).toBe(same);
  });

  it('compares a deeply nested value without exhausting the stack', () => {
    let deep: unknown = [];
    for (let depth = 0; depth < DEEP_NESTING; depth += 1) deep = [deep];

    expect(sameJson(deep, deep)).toBe(true);
  });

  it('holds for every JSON value against its own JSON round trip, except -0 (property)', async () => {
    await fc.assert(
      fc.property(fc.jsonValue(), (value) => {
        const text = JSON.stringify(value);
        const hasNegativeZero = text !== JSON.stringify(value, (_key, item: unknown) => (Object.is(item, -0) ? 1 : item));
        expect(sameJson(value, JSON.parse(text))).toBe(!hasNegativeZero);
      }),
      PROPERTY_PARAMS,
    );
  });
});

describe('encodeStoredJson', () => {
  it.each([
    ['a Date', z.date(), new Date(0)],
    ['a transform', z.string().transform((text) => text.length), 'abc'],
    ['a trim that changes the value', z.string().trim(), ' a '],
    ['a default that adds a field', z.object({ a: z.string().default('x') }), {}],
    ['a key the schema strips', z.object({ a: z.number() }), { a: 1, extra: 2 }],
    ['-0', z.number(), -0],
    ['an undefined field', z.object({ a: z.string().optional() }), { a: undefined }],
    ['a bigint', z.unknown(), 1n],
    ['a function', z.unknown(), () => 1],
    ['a refine that throws', z.unknown().refine(() => {
      throw new Error('refine');
    }), 1],
  ])('rejects %s', (_case, schema: z.ZodType, value) => {
    expect(encodeStoredJson(schema, value)).toBeUndefined();
  });

  it('keeps lone surrogates inside the data, escaped by JSON', () => {
    const text = encodeStoredJson(z.string(), 'a\uD800b');

    expect(text).toBe('"a\\ud800b"');
    expect(JSON.parse(text ?? '')).toBe('a\uD800b');
  });
});

describe('isStorableText', () => {
  it.each([
    ['plain text', 'abc', true],
    ['an emoji (a valid surrogate pair)', '\u{1F600}', true],
    ['NUL', 'a\u0000b', true],
    ['a lone high surrogate', 'a\uD800', false],
    ['a lone low surrogate', '\uDC00b', false],
    ['a swapped pair', '\uDE00\uD83D', false],
    ['a number', 5, false],
  ])('accepts %s only when SQLite keeps it as is', (...[, value, storable]) => {
    expect(isStorableText(value)).toBe(storable);
  });
});

describe('storedNow', () => {
  it.each([
    ['year 10000', Date.UTC(10_000, 0, 1)],
    ['a year before 0', Date.UTC(-1, 0, 1)],
    ['NaN', Number.NaN],
    ['infinity', Number.POSITIVE_INFINITY],
  ])('gives no timestamp for %s', (_case, ms) => {
    expect(storedNow({ now: () => ms })).toBeUndefined();
  });

  it('gives the last millisecond of year 9999', () => {
    expect(storedNow({ now: () => Date.UTC(10_000, 0, 1) - 1 })).toBe('9999-12-31T23:59:59.999Z');
  });
});
