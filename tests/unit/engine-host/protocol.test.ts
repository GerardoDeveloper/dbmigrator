// Protocolo core ⇄ engine (001 T024, §12.2, 012 FR-005): sobre versionado y uniones discriminadas estrictas por
// sentido; una versión desconocida o un mensaje inválido se rechazan con un código estable y sin eco del contenido.
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { PROTOCOL_ERROR_CODES, PROTOCOL_VERSION, decodeEngineCommand, decodeEngineEvent } from '@engine-host/protocol';

import { PROPERTY_PARAMS } from '../../support/property';

const ID = '0190f5a2-7b3c-7d4e-8f00-1a2b3c4d5e6f';
const OTHER_ID = '0190f5a2-7b3c-7d4e-8f00-1a2b3c4d5e70';
const SECRET = 'hunter2-S3cr3t!';

const INVALID = { ok: false, error: { code: PROTOCOL_ERROR_CODES.invalidMessage } };
const UNSUPPORTED = { ok: false, error: { code: PROTOCOL_ERROR_CODES.unsupportedVersion } };

/** Sobre válido con el `type` y el `payload` dados. */
const message = (type: string, payload: unknown = {}) => ({
  protocolVersion: PROTOCOL_VERSION,
  messageId: ID,
  type,
  payload,
});

describe('decodeEngineCommand', () => {
  it.each(['Pause', 'Resume', 'Cancel', 'EmergencyStop', 'Shutdown'])('accepts %s with an empty payload', (type) => {
    expect(decodeEngineCommand(message(type))).toStrictEqual({ ok: true, value: message(type) });
  });

  it('accepts an Ack that names the persisted message', () => {
    const ack = message('Ack', { ackedMessageId: OTHER_ID });

    expect(decodeEngineCommand(ack)).toStrictEqual({ ok: true, value: ack });
  });

  it.each<[string, unknown]>([
    ['an Ack without the acked id', message('Ack')],
    ['an Ack with a non-uuid id', message('Ack', { ackedMessageId: '42' })],
    ['a payload with an extra key', message('Pause', { password: SECRET })],
    ['an envelope with an extra key', { ...message('Pause'), password: SECRET }],
    ['a missing payload', { protocolVersion: PROTOCOL_VERSION, messageId: ID, type: 'Pause' }],
    ['a non-uuid message id', { ...message('Cancel'), messageId: SECRET }],
    ['an event sent as a command', message('Heartbeat')],
    ['a type that does not exist yet', message('StartRun', { password: SECRET })],
    ['a type from the prototype chain', message('__proto__')],
    ['a lower-case type', message('pause')],
  ])('rejects %s without echoing it', (_case, raw) => {
    const result = decodeEngineCommand(raw);

    expect(result).toStrictEqual(INVALID);
    expect(JSON.stringify(result)).not.toContain('hunter2');
  });
});

describe('decodeEngineEvent', () => {
  it('accepts a Heartbeat', () => {
    expect(decodeEngineEvent(message('Heartbeat'))).toStrictEqual({ ok: true, value: message('Heartbeat') });
  });

  it('accepts a FatalError with a stable code', () => {
    const fatal = message('FatalError', { code: 'DRIVER_CRASHED' });

    expect(decodeEngineEvent(fatal)).toStrictEqual({ ok: true, value: fatal });
  });

  it.each<[string, unknown]>([
    ['free text as the fatal code', message('FatalError', { code: `connect failed: ${SECRET}` })],
    ['a fatal code too long', message('FatalError', { code: 'A'.repeat(65) })],
    ['a fatal error with a message', message('FatalError', { code: 'X', message: SECRET })],
    ['a command sent as an event', message('Shutdown')],
  ])('rejects %s', (_case, raw) => {
    expect(decodeEngineEvent(raw)).toStrictEqual(INVALID);
  });
});

describe('protocol version', () => {
  it.each<unknown>([0, 2, '1', 1.5, null, -1])('rejects version %j with its own code', (version) => {
    expect(decodeEngineCommand({ ...message('Pause'), protocolVersion: version })).toStrictEqual(UNSUPPORTED);
    expect(decodeEngineEvent({ ...message('Heartbeat'), protocolVersion: version })).toStrictEqual(UNSUPPORTED);
  });

  it('rejects a future version even when the rest would be valid (property)', async () => {
    await fc.assert(
      fc.property(
        fc.integer().filter((version) => version !== PROTOCOL_VERSION),
        (version) => !decodeEngineCommand({ ...message('Pause'), protocolVersion: version }).ok,
      ),
      PROPERTY_PARAMS,
    );
  });

  it.each<unknown>([
    undefined,
    null,
    'Pause',
    1,
    [],
    [PROTOCOL_VERSION],
    { messageId: ID, type: 'Pause', payload: {} },
  ])('rejects %j, which is not an envelope, as invalid', (raw) => {
    expect(decodeEngineCommand(raw)).toStrictEqual(INVALID);
  });

  it('does not read protocolVersion from the prototype chain', () => {
    const raw: unknown = Object.assign(Object.create({ protocolVersion: PROTOCOL_VERSION }) as object, {
      messageId: ID,
      type: 'Pause',
      payload: {},
    });

    expect(decodeEngineCommand(raw)).toStrictEqual(INVALID);
  });
});

describe('rejection never echoes the message (property)', () => {
  it('returns only the code for any invalid payload', async () => {
    await fc.assert(
      fc.property(fc.jsonValue(), (payload) => {
        const result = decodeEngineCommand(message('StartRun', payload));
        return JSON.stringify(result) === JSON.stringify(INVALID);
      }),
      PROPERTY_PARAMS,
    );
  });
});
