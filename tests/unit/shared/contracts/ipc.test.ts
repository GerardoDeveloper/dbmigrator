// Contrato IPC (001 T031, NC-012.5): el mapa único se exporta entero a JSON Schema (los comandos de Tauri de 012 T004
// se generan de ahí), ningún bigint lo cruza y los nombres de la cadena de prototipos no son canales.
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import {
  AppInfo,
  BigIntString,
  IPC_CONTRACT,
  IPC_ERROR_MESSAGES,
  isIpcChannel,
  isIpcErrorCode,
  type IpcErrorCode,
} from '@shared/contracts/ipc';

import { PROPERTY_PARAMS } from '../../../support/property';

const ABOVE_2_53 = '9007199254740993';

const VALID_INFO = {
  version: '0.1.0',
  os: { platform: 'linux', release: '6.8.0', arch: 'x64' },
  dataPaths: {
    userData: '/home/u/.local/share/dbmigrator',
    logs: '/home/u/.local/share/dbmigrator/logs',
    temp: '/tmp',
  },
  secretsBackend: 'os_keystore',
} as const;

describe('IPC_CONTRACT', () => {
  it.each(Object.entries(IPC_CONTRACT))('exports %s to JSON Schema in both directions', (_channel, entry) => {
    expect(() => z.toJSONSchema(entry.request, { io: 'input' })).not.toThrow();
    expect(() => z.toJSONSchema(entry.response, { io: 'output' })).not.toThrow();
  });

  it('would catch a schema that JSON Schema cannot represent (control)', () => {
    expect(() => z.toJSONSchema(z.strictObject({ count: z.bigint() }))).toThrow();
    expect(() =>
      z.toJSONSchema(
        z.string().transform((value) => value.length),
        { io: 'output' },
      ),
    ).toThrow();
  });

  it('declares only app:getInfo and log:write for now', () => {
    expect(Object.keys(IPC_CONTRACT)).toStrictEqual(['app:getInfo', 'log:write']);
  });
});

describe('isIpcChannel', () => {
  it('accepts a declared channel', () => {
    expect(isIpcChannel('app:getInfo')).toBe(true);
  });

  it.each(['__proto__', 'constructor', 'toString', 'hasOwnProperty', 'valueOf', '', 'app:getinfo', 'app:getInfo '])(
    'rejects %j',
    (name) => {
      expect(isIpcChannel(name)).toBe(false);
    },
  );

  it.each([undefined, null, 1, {}, ['app:getInfo'], Symbol('app:getInfo')])('rejects the non-string %s', (value) => {
    expect(isIpcChannel(value)).toBe(false);
  });

  it('rejects every string outside the map (property)', async () => {
    await fc.assert(
      fc.property(
        fc.string().filter((name) => name !== 'app:getInfo'),
        (name) => !isIpcChannel(name),
      ),
      PROPERTY_PARAMS,
    );
  });
});

describe('BigIntString', () => {
  it('keeps every digit of a value above 2^53', () => {
    const parsed = BigIntString.parse(ABOVE_2_53);

    expect(parsed).toBe(ABOVE_2_53);
    expect(BigInt(parsed)).toBe(2n ** 53n + 1n);
  });

  it('rejects a raw bigint', () => {
    expect(BigIntString.safeParse(2n ** 53n + 1n).success).toBe(false);
  });

  it.each(['', '-', '-0', '01', '+1', '1.5', '1e3', ' 1', '0x10', '-0x1', '١'])('rejects the malformed %j', (value) => {
    expect(BigIntString.safeParse(value).success).toBe(false);
  });

  it.each(['0', '-1', '18446744073709551615', '-9223372036854775808'])('accepts %j', (value) => {
    expect(BigIntString.parse(value)).toBe(value);
  });

  it('rejects more than 20 digits', () => {
    expect(BigIntString.safeParse('1'.repeat(21)).success).toBe(false);
  });

  it('round-trips any 64-bit integer through its decimal string (property)', async () => {
    await fc.assert(
      fc.property(fc.bigInt({ min: -(2n ** 63n), max: 2n ** 64n - 1n }), (value) => {
        return BigInt(BigIntString.parse(value.toString())) === value;
      }),
      PROPERTY_PARAMS,
    );
  });
});

describe('AppInfo', () => {
  it('accepts a complete answer', () => {
    expect(AppInfo.parse(VALID_INFO)).toStrictEqual(VALID_INFO);
  });

  it('rejects an extra field, so nothing unplanned reaches the WebView', () => {
    expect(AppInfo.safeParse({ ...VALID_INFO, masterKey: 'k' }).success).toBe(false);
  });

  it.each([
    ['an unknown platform', { ...VALID_INFO, os: { ...VALID_INFO.os, platform: 'darwin' } }],
    ['an unknown secrets backend', { ...VALID_INFO, secretsBackend: 'safe_storage' }],
    ['an empty version', { ...VALID_INFO, version: '' }],
    ['an empty path', { ...VALID_INFO, dataPaths: { ...VALID_INFO.dataPaths, logs: '' } }],
    ['a path too long', { ...VALID_INFO, dataPaths: { ...VALID_INFO.dataPaths, temp: 'a'.repeat(4097) } }],
  ])('rejects %s', (_case, value) => {
    expect(AppInfo.safeParse(value).success).toBe(false);
  });
});

// Los códigos que el borde usa por nombre, escritos como literales tipados: uno mal escrito no compila.
const NAMED_CODES: readonly IpcErrorCode[] = [
  'IPC_UNKNOWN_CHANNEL',
  'IPC_INVALID_REQUEST',
  'IPC_INVALID_RESPONSE',
  'IPC_ABORTED',
  'IPC_INTERNAL',
];

describe('IPC error list', () => {
  it('gives every named code a fixed, non-empty message', () => {
    for (const code of NAMED_CODES) expect(IPC_ERROR_MESSAGES[code].length).toBeGreaterThan(0);
    expect(new Set(NAMED_CODES)).toStrictEqual(new Set(Object.keys(IPC_ERROR_MESSAGES)));
  });

  it.each(Object.keys(IPC_ERROR_MESSAGES))('accepts the listed code %s', (code) => {
    expect(isIpcErrorCode(code)).toBe(true);
  });

  it.each<unknown>([
    '__proto__',
    'toString',
    'ipc_internal',
    'IPC_INTERNAL ',
    '',
    7,
    null,
    undefined,
    {},
    new String('IPC_INTERNAL'),
  ])('rejects %j as error code', (value) => {
    expect(isIpcErrorCode(value)).toBe(false);
  });
});
