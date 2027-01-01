// Redacción por nombre de clave (001 T045, 015 FR-042): términos a cualquier profundidad, sin distinguir mayúsculas ni
// separadores; ciclos, getters y Proxies hostiles, profundidad máxima y `__proto__` como dato. Propiedades con semilla
// fija y prueba de escala lineal contando lecturas, sin reloj.
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { createRedactor, isRedactedRecord } from '@lib/redaction';

import { PROPERTY_PARAMS } from '../../../support/property.ts';
import { assertScale, MIN_SCALE_SIZE } from '../../../support/scale.ts';

const CENSOR = '[X]';
const redact = createRedactor({ terms: ['password', 'connectionString', 'token'], censor: CENSOR, maxDepth: 4 });

describe('createRedactor', () => {
  it('censors a sensitive key at the root and below, whatever its case or separators', () => {
    expect(
      redact({
        password: 'a',
        nested: { Password: 'b', DB_PASSWORD: 'c', 'connection-string': 'd', accessToken: 'e' },
        safe: 'kept',
      }),
    ).toEqual({
      password: CENSOR,
      nested: { Password: CENSOR, DB_PASSWORD: CENSOR, 'connection-string': CENSOR, accessToken: CENSOR },
      safe: 'kept',
    });
  });

  it('censors a sensitive key whose value is an object, without walking into it', () => {
    expect(redact({ token: { inner: 'secret' } })).toEqual({ token: CENSOR });
  });

  it('copies arrays element by element and keeps primitives, dropping functions and symbols', () => {
    expect(redact([{ password: 'a' }, 1, true, null, 2n, 'x'])).toEqual([{ password: CENSOR }, 1, true, null, 2n, 'x']);
    expect(redact({ fn: () => 1, sym: Symbol('s') })).toEqual({ fn: undefined, sym: undefined });
    expect(redact(undefined)).toBeUndefined();
  });

  it('never returns the received object', () => {
    const input = { a: { b: 1 } };
    const output = redact(input);
    expect(output).not.toBe(input);
    expect(isRedactedRecord(output) && output['a']).not.toBe(input.a);
  });

  it('cuts a cycle and anything past the maximum depth', () => {
    const cyclic: Record<string, unknown> = { name: 'n' };
    cyclic['self'] = cyclic;
    expect(redact(cyclic)).toEqual({ name: 'n', self: CENSOR });
    expect(redact({ a: { b: { c: { d: { e: 1 } } } } })).toEqual({ a: { b: { c: { d: CENSOR } } } });
  });

  it('copies a repeated (not cyclic) reference twice', () => {
    const shared = { v: 1 };
    expect(redact({ a: shared, b: shared })).toEqual({ a: { v: 1 }, b: { v: 1 } });
  });

  it('censors what cannot be read: a throwing getter or a hostile Proxy', () => {
    const getter = Object.defineProperty({ ok: 1 }, 'boom', {
      enumerable: true,
      get: () => {
        throw new Error('password=hunter2');
      },
    });
    const proxy = new Proxy(
      {},
      {
        ownKeys: () => {
          throw new Error('hunter2');
        },
      },
    );
    expect(redact(getter)).toEqual({ ok: 1, boom: CENSOR });
    expect(redact({ inner: proxy })).toEqual({ inner: CENSOR });
    expect(JSON.stringify(redact({ getter, proxy }))).not.toContain('hunter2');
  });

  it('keeps a __proto__ key as data, without changing the prototype of the copy', () => {
    const input: unknown = JSON.parse('{"__proto__": {"password": "p"}, "a": 1}');
    const output = redact(input);
    expect(Object.getPrototypeOf(output)).toBe(Object.prototype);
    expect(isRedactedRecord(output) && Object.hasOwn(output, '__proto__')).toBe(true);
    expect(JSON.stringify(output)).not.toContain('"p"');
  });

  it('ignores empty terms after normalizing, so they do not censor every key', () => {
    const loose = createRedactor({ terms: ['', '--'], censor: CENSOR, maxDepth: 2 });
    expect(loose({ a: 1 })).toEqual({ a: 1 });
  });

  it('tells a copied record apart from an array or a primitive', () => {
    expect(isRedactedRecord({})).toBe(true);
    expect(isRedactedRecord([])).toBe(false);
    expect(isRedactedRecord(null)).toBe(false);
    expect(isRedactedRecord('x')).toBe(false);
  });
});

describe('createRedactor properties', () => {
  const secret = fc.string({ minLength: 6, maxLength: 12 }).map((value) => `S3cr3t-${value}`);

  it('never lets the value of a sensitive key through, at any depth (property)', async () => {
    await fc.assert(
      fc.property(secret, fc.array(fc.constantFrom('a', 'b', 'items'), { maxLength: 2 }), (value, path) => {
        let tree: unknown = { password: value };
        for (const key of path) tree = { [key]: tree };
        return !JSON.stringify(redact(tree), (_key, v: unknown) => (typeof v === 'bigint' ? '' : v)).includes(value);
      }),
      PROPERTY_PARAMS,
    );
  });

  it('never throws on arbitrary values (fuzz)', async () => {
    await fc.assert(
      fc.property(fc.anything({ withBigInt: true, withMap: true, withSet: true, withDate: true }), (value) => {
        redact(value);
        return true;
      }),
      PROPERTY_PARAMS,
    );
  });
});

describe('createRedactor scale', () => {
  it('reads each key once: linear in the number of keys', () => {
    const measured = assertScale({
      size: MIN_SCALE_SIZE,
      growth: 'linear',
      run: (n, counter) => {
        const target: Record<string, number> = {};
        for (let index = 0; index < n; index += 1) target[`k${String(index)}`] = index;
        const counted = new Proxy(target, {
          get: (object, key, receiver) => {
            counter.tick();
            const value: unknown = Reflect.get(object, key, receiver);
            return value;
          },
        });
        redact(counted);
        return undefined;
      },
    });
    expect(measured.ratio).toBeLessThanOrEqual(measured.limit);
  });
});
