// Errores de la App DB (001 T042, L-019): del error capturado solo sale un código con forma de código de SQLite o del
// SO, nunca el mensaje, y los códigos de archivo ajeno o dañado se traducen a los de la lista cerrada.
import { describe, expect, it } from 'vitest';

import {
  isLockedByOther,
  readFailure,
  storageCodeOf,
  storageConditionOf,
  withStorageCode,
} from '@infrastructure/app-db/AppDbOpenError';

const withCode = (code: unknown): Error => Object.assign(new Error('SELECT secret FROM vault'), { code });

describe('storageCodeOf and withStorageCode', () => {
  it.each(['SQLITE_FULL', 'SQLITE_IOERR_WRITE', 'ENOSPC', 'EACCES'])('keeps the code %s', (code) => {
    expect(storageCodeOf(withCode(code))).toBe(code);
    expect(withStorageCode(withCode(code))).toEqual({ storageCode: code });
  });

  it.each([
    ['a message-like code', 'password=hunter2'],
    ['a lowercase code', 'sqlite_full'],
    ['a numeric code', 13],
    ['an overlong code', `SQLITE_${'A'.repeat(50)}`],
  ])('drops %s', (_case, code) => {
    expect(storageCodeOf(withCode(code))).toBeUndefined();
    expect(withStorageCode(withCode(code))).toEqual({});
  });

  it.each([null, undefined, 'SQLITE_FULL', 42, {}])('returns nothing for a value without a code: %s', (value) => {
    expect(storageCodeOf(value)).toBeUndefined();
  });
});

describe('readFailure', () => {
  it('maps a file that is not SQLite, a damaged one and any other failure', () => {
    expect(readFailure(withCode('SQLITE_NOTADB'))).toEqual({ code: 'not_a_database' });
    expect(readFailure(withCode('SQLITE_CORRUPT'))).toEqual({ code: 'corrupt' });
    expect(readFailure(withCode('SQLITE_CORRUPT_INDEX'))).toEqual({ code: 'corrupt' });
    expect(readFailure(withCode('SQLITE_CANTOPEN'))).toEqual({ code: 'open_failed', storageCode: 'SQLITE_CANTOPEN' });
    expect(readFailure(new Error('no code'))).toEqual({ code: 'open_failed' });
  });

  it('never carries the message of the error', () => {
    expect(JSON.stringify(readFailure(withCode('SQLITE_BUSY')))).not.toContain('secret');
  });
});

describe('storageConditionOf (001 T043)', () => {
  it.each([
    ['SQLITE_FULL', 'disk_full'],
    ['ENOSPC', 'disk_full'],
    ['EDQUOT', 'disk_full'],
    ['EACCES', 'permission_denied'],
    ['EPERM', 'permission_denied'],
    ['EROFS', 'permission_denied'],
    ['SQLITE_READONLY', 'permission_denied'],
    ['SQLITE_READONLY_DIRECTORY', 'permission_denied'],
    ['SQLITE_PERM', 'permission_denied'],
    ['SQLITE_BUSY', 'locked'],
    ['SQLITE_BUSY_RECOVERY', 'locked'],
    ['SQLITE_LOCKED', 'locked'],
    ['SQLITE_CANTOPEN', undefined],
    ['SQLITE_IOERR_WRITE', undefined],
  ] as const)('reads %s as %s', (storageCode, condition) => {
    expect(storageConditionOf({ code: 'open_failed', storageCode })).toBe(condition);
  });

  it('says nothing for an error without a storage code', () => {
    expect(storageConditionOf({ code: 'corrupt' })).toBeUndefined();
    expect(storageConditionOf({ code: 'open_failed' })).toBeUndefined();
  });
});

describe('isLockedByOther (001 T043)', () => {
  it.each([
    ['SQLITE_BUSY', true],
    ['SQLITE_BUSY_TIMEOUT', true],
    ['SQLITE_LOCKED_SHAREDCACHE', true],
    ['SQLITE_CANTOPEN', false],
    ['EBUSY', false],
  ] as const)('reads %s as %s', (code, expected) => {
    expect(isLockedByOther(Object.assign(new Error('x'), { code }))).toBe(expected);
  });

  it('says false for something that is not an error with a code', () => {
    expect(isLockedByOther('SQLITE_BUSY')).toBe(false);
    expect(isLockedByOther(null)).toBe(false);
    expect(isLockedByOther({ code: 42 })).toBe(false);
  });
});
