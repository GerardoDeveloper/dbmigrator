// Piezas comunes de los Repository de la App DB (001 T042): hora de guardado en UTC, errores sin mensaje y JSON que
// se lee sin lanzar.
import { describe, expect, it } from 'vitest';

import { parseJson, STORED_TIMESTAMP, storageFailure, storedNow } from '@infrastructure/app-db/storedRows';

import { FakeClock } from '../../../support/clock.ts';

describe('storedNow', () => {
  it('writes the clock time as ISO 8601 in UTC, which the read schema accepts', () => {
    const stamp = storedNow(new FakeClock(Date.UTC(2027, 0, 1, 12, 30, 45, 123)));

    expect(stamp).toBe('2027-01-01T12:30:45.123Z');
    expect(STORED_TIMESTAMP.safeParse(stamp).success).toBe(true);
    expect(STORED_TIMESTAMP.safeParse('2027-01-01 12:30').success).toBe(false);
  });
});

describe('storageFailure', () => {
  it('keeps only a known code and never the message', () => {
    const full = Object.assign(new Error('INSERT secret'), { code: 'SQLITE_FULL' });

    expect(storageFailure(full)).toEqual({ ok: false, error: { code: 'storage_failed', storageCode: 'SQLITE_FULL' } });
    expect(storageFailure(new Error('INSERT secret'))).toEqual({ ok: false, error: { code: 'storage_failed' } });
  });
});

describe('parseJson', () => {
  it('parses valid JSON and reports invalid JSON without throwing', () => {
    expect(parseJson('{"a":[1,"b",null]}')).toEqual({ ok: true, value: { a: [1, 'b', null] } });
    expect(parseJson('{"a":')).toEqual({ ok: false, error: undefined });
    expect(parseJson('')).toEqual({ ok: false, error: undefined });
  });
});
