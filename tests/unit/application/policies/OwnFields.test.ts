// Lectura defensiva (001 T059, NC-001.9): `readOwn` lee solo propiedades propias y convierte una lectura que lanza en
// un error esperado; `freezeOwn` congela un valor cuyas claves opcionales ausentes no se leen de Object.prototype.
import { describe, expect, it } from 'vitest';

import { absentFields, freezeOwn, readOwn } from '@application/policies/OwnFields';

const SECRET = 'db://admin:hunter2@prod';

describe('readOwn', () => {
  it('reads an own property', () => {
    expect(readOwn({ action: 'write' }, 'action')).toStrictEqual({ ok: true, value: 'write' });
  });

  it.each<[string, unknown]>([
    ['an inherited property', Object.create({ action: 'write' }) as unknown],
    ['a missing property', {}],
    ['null', null],
    ['a string', 'action'],
    ['undefined', undefined],
  ])('reads nothing from %s', (_case, value) => {
    expect(readOwn(value, 'action')).toStrictEqual({ ok: true, value: undefined });
  });

  it.each<[string, () => unknown]>([
    [
      'a getter that throws',
      () => ({
        get action(): never {
          throw new Error(SECRET);
        },
      }),
    ],
    [
      'a revoked proxy',
      () => {
        const { proxy, revoke } = Proxy.revocable({ action: 'write' }, {});
        revoke();
        return proxy;
      },
    ],
    [
      'a proxy whose get trap throws',
      () =>
        new Proxy(
          { action: 'write' },
          {
            get: () => {
              throw new Error(SECRET);
            },
          },
        ),
    ],
  ])('turns %s into UNREADABLE without the message', (_case, make) => {
    const result = readOwn(make(), 'action');

    expect(result).toStrictEqual({ ok: false, error: 'UNREADABLE' });
    expect(JSON.stringify(result)).not.toContain('hunter2');
  });

  it('reads a getter once', () => {
    let reads = 0;
    const value = {
      get action(): string {
        reads += 1;
        return 'write';
      },
    };

    readOwn(value, 'action');

    expect(reads).toBe(1);
  });
});

describe('absentFields and freezeOwn', () => {
  it('builds a frozen prototype that answers undefined for each key', () => {
    const absent = absentFields('runId', 'confirmationId');

    expect(Object.isFrozen(absent)).toBe(true);
    expect(Reflect.get(absent, 'runId')).toBeUndefined();
    expect(Object.keys(absent)).toStrictEqual([]);
  });

  it('freezes the value and keeps its own keys and equality', () => {
    const frozen = freezeOwn({ action: 'write' }, absentFields('runId'));

    expect(Object.isFrozen(frozen)).toBe(true);
    expect(frozen).toStrictEqual({ action: 'write' });
    expect(Object.hasOwn(frozen, 'runId')).toBe(false);
  });

  it('shields an absent optional key from a polluted Object.prototype', () => {
    const frozen: { readonly action: string; readonly runId?: string } = freezeOwn(
      { action: 'write' },
      absentFields('runId'),
    );
    Object.defineProperty(Object.prototype, 'runId', { value: SECRET, configurable: true, writable: true });
    try {
      expect(frozen.runId).toBeUndefined();
    } finally {
      Reflect.deleteProperty(Object.prototype, 'runId');
    }
  });
});
