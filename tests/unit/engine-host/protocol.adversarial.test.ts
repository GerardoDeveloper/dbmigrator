// Pruebas adversariales del protocolo core ⇄ engine (001 T024, test-breaker): los decodificadores nunca lanzan,
// rechazan versión desconocida, claves de más y tipos cruzados, y el error trae solo el código.
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { PROTOCOL_ERROR_CODES, PROTOCOL_VERSION, decodeEngineCommand, decodeEngineEvent } from '@engine-host/protocol';

import { PROPERTY_PARAMS } from '../../support/property';

const ID = '0190f5a2-7b3c-7d4e-8f00-1a2b3c4d5e6f';
const SECRET = 'hunter2-S3cr3t!';

const INVALID = { ok: false, error: { code: PROTOCOL_ERROR_CODES.invalidMessage } };
const UNSUPPORTED = { ok: false, error: { code: PROTOCOL_ERROR_CODES.unsupportedVersion } };

const message = (type: string, payload: unknown = {}) => ({
  protocolVersion: PROTOCOL_VERSION,
  messageId: ID,
  type,
  payload,
});

const decoders = [
  ['decodeEngineCommand', decodeEngineCommand],
  ['decodeEngineEvent', decodeEngineEvent],
] as const;

describe.each(decoders)('%s adversarial: entradas hostiles', (_name, decode) => {
  it('does not throw on a Proxy whose descriptor trap throws', () => {
    // Entrada mínima: new Proxy({}, { getOwnPropertyDescriptor() { throw … } }).
    const raw = new Proxy(
      {},
      {
        getOwnPropertyDescriptor: () => {
          throw new Error(SECRET);
        },
      },
    );

    expect(() => decode(raw)).not.toThrow();
  });

  it('does not throw on a protocolVersion getter that throws', () => {
    const raw = {
      get protocolVersion(): number {
        throw new Error(SECRET);
      },
    };

    expect(() => decode(raw)).not.toThrow();
  });

  it('does not throw on a valid version and a payload getter that throws', () => {
    const raw = {
      protocolVersion: PROTOCOL_VERSION,
      messageId: ID,
      type: 'Heartbeat',
      get payload(): unknown {
        throw new Error(SECRET);
      },
    };

    expect(() => decode(raw)).not.toThrow();
  });

  it('does not throw on a Proxy whose ownKeys trap throws', () => {
    const raw = new Proxy(message('Heartbeat'), {
      ownKeys: () => {
        throw new Error(SECRET);
      },
    });

    expect(() => decode(raw)).not.toThrow();
  });

  it.each([
    ['0', 0],
    ['2', 2],
    ['the string "1"', '1'],
    ['1n', 1n],
    ['NaN', Number.NaN],
    ['Infinity', Number.POSITIVE_INFINITY],
    ['1.0000001', 1.0000001],
    ['a Number object', new Number(1)],
    ['null', null],
  ])('rejects protocolVersion %s as unsupported', (_case, version) => {
    expect(decode({ ...message('Heartbeat'), protocolVersion: version })).toStrictEqual(UNSUPPORTED);
  });

  it('rejects an own __proto__ key from JSON.parse', () => {
    const raw: unknown = JSON.parse(
      `{"protocolVersion":1,"messageId":"${ID}","type":"Shutdown","payload":{},"__proto__":{"x":1}}`,
    );

    expect(decode(raw)).toStrictEqual(INVALID);
  });

  it('rejects an own __proto__ key inside an empty payload', () => {
    const raw: unknown = JSON.parse(
      `{"protocolVersion":1,"messageId":"${ID}","type":"Heartbeat","payload":{"__proto__":{"x":1}}}`,
    );

    expect(decode(raw)).toStrictEqual(INVALID);
  });

  it.each([
    ['an array', [1]],
    ['a string', SECRET],
    ['undefined', undefined],
    ['a function', () => 1],
  ])('rejects %s as invalid', (_case, raw) => {
    expect(decode(raw)).toStrictEqual(INVALID);
  });

  it('survives a hugely nested payload and a huge messageId without echo', () => {
    let deep: unknown = SECRET;
    for (let level = 0; level < 10_000; level += 1) deep = { child: deep };
    const nested = decode(message('Heartbeat', deep));
    const huge = decode({ ...message('Heartbeat'), messageId: SECRET.repeat(100_000) });

    expect(nested).toStrictEqual(INVALID);
    expect(huge).toStrictEqual(INVALID);
  });

  it('never throws and never echoes for any JSON value (fuzzing)', async () => {
    await fc.assert(
      fc.property(
        fc.jsonValue(),
        fc.constantFrom('Heartbeat', 'Ack', 'Pause', 'FatalError', SECRET),
        (payload, type) => {
          const result = decode({ ...message(type, payload) });
          return result.ok || JSON.stringify(result) === JSON.stringify(INVALID);
        },
      ),
      PROPERTY_PARAMS,
    );
  });
});

describe('protocol adversarial: sentido y forma', () => {
  it.each(['Heartbeat', 'FatalError'])('decodeEngineCommand rejects the event %s', (type) => {
    expect(decodeEngineCommand(message(type, type === 'FatalError' ? { code: 'X' } : {}))).toStrictEqual(INVALID);
  });

  it.each(['Pause', 'Resume', 'Cancel', 'EmergencyStop', 'Shutdown'])(
    'decodeEngineEvent rejects the command %s',
    (type) => {
      expect(decodeEngineEvent(message(type))).toStrictEqual(INVALID);
    },
  );

  it.each([
    ['an empty payload', {}],
    ['an extra key', { ackedMessageId: ID, secret: SECRET }],
    ['a non-uuid id', { ackedMessageId: SECRET }],
    ['an uppercase-braced id', { ackedMessageId: `{${ID}}` }],
  ])('rejects an Ack with %s', (_case, payload) => {
    expect(decodeEngineCommand(message('Ack', payload))).toStrictEqual(INVALID);
  });

  it.each(['', 'a', 'É', 'A\u0000', 'Ａ', 'A\n', 'A\u0301', '\uFEFFA', 'A😀', 'A'.repeat(65), ' A'])(
    'rejects the FatalError code %j',
    (code) => {
      expect(decodeEngineEvent(message('FatalError', { code }))).toStrictEqual(INVALID);
    },
  );

  it('accepts a FatalError code at the 64-character limit', () => {
    expect(decodeEngineEvent(message('FatalError', { code: 'A'.repeat(64) })).ok).toBe(true);
  });

  it('returns a copy: mutating the raw message after decoding changes nothing', () => {
    const raw = message('Ack', { ackedMessageId: ID });
    const decoded = decodeEngineCommand(raw);
    (raw.payload as { ackedMessageId: string }).ackedMessageId = SECRET;

    expect(JSON.stringify(decoded)).not.toContain(SECRET);
  });

  it('rejects a message whose type sits on the prototype', () => {
    const raw = Object.assign(Object.create({ type: 'Heartbeat' }) as object, {
      protocolVersion: PROTOCOL_VERSION,
      messageId: ID,
      payload: {},
    });

    expect(decodeEngineEvent(raw)).toStrictEqual(INVALID);
  });
});
