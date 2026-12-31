// Sobre shell ⇄ core (012 FR-005, NC-012.5): Request y Shutdown del shell, Response de core con el requestId del pedido;
// versión propia, campos estrictos y rechazos solo con código.
import { describe, expect, it } from 'vitest';

import { PROTOCOL_ERROR_CODES } from '@engine-host/protocol';
import { decodeCoreReply, decodeShellCommand, SHELL_PROTOCOL_VERSION } from '@main/shell-protocol';

const ID = '0190a3b4-0000-7000-8000-000000000001';
const OTHER = '0190a3b4-0000-7000-8000-000000000002';
const request = (payload: unknown): unknown => ({ protocolVersion: 1, messageId: ID, type: 'Request', payload });

describe('decodeShellCommand', () => {
  it('accepts a Request with a channel and any request value', () => {
    const message = request({ channel: 'app:getInfo', request: {} });

    expect(SHELL_PROTOCOL_VERSION).toBe(1);
    expect(decodeShellCommand(message)).toEqual({ ok: true, value: message });
  });

  it('accepts a Shutdown', () => {
    const message = { protocolVersion: 1, messageId: ID, type: 'Shutdown', payload: {} };

    expect(decodeShellCommand(message)).toEqual({ ok: true, value: message });
  });

  it.each([
    ['an empty channel', request({ channel: '', request: {} })],
    ['a channel longer than 128', request({ channel: 'x'.repeat(129), request: {} })],
    ['an extra payload field', request({ channel: 'app:getInfo', request: {}, password: 'hunter2' })],
    ['a missing request', request({ channel: 'app:getInfo' })],
    ['a non-UUID messageId', { protocolVersion: 1, messageId: 'x', type: 'Shutdown', payload: {} }],
    ['an unknown type', { protocolVersion: 1, messageId: ID, type: 'Response', payload: {} }],
  ])('rejects %s with only a code', (_case, message) => {
    const result = decodeShellCommand(message);

    expect(result).toEqual({ ok: false, error: { code: PROTOCOL_ERROR_CODES.invalidMessage } });
    expect(JSON.stringify(result)).not.toContain('hunter2');
  });

  it('rejects another version', () => {
    expect(decodeShellCommand({ protocolVersion: 2, messageId: ID, type: 'Shutdown', payload: {} })).toEqual({
      ok: false,
      error: { code: PROTOCOL_ERROR_CODES.unsupportedVersion },
    });
  });
});

describe('decodeCoreReply', () => {
  const reply = (result: unknown): unknown => ({
    protocolVersion: 1,
    messageId: OTHER,
    type: 'Response',
    payload: { requestId: ID, result },
  });

  it.each([
    [{ ok: true, data: { anything: 1 } }],
    [{ ok: false, error: { code: 'IPC_UNKNOWN_CHANNEL', message: 'Unknown IPC channel' } }],
    [{ ok: false, error: { code: 'IPC_INVALID_REQUEST', message: 'Invalid IPC request', fieldPath: 'a.b' } }],
  ])('accepts the response %j', (result) => {
    expect(decodeCoreReply(reply(result)).ok).toBe(true);
  });

  it.each([
    [{ ok: false, error: { code: 'NOT_A_CODE', message: 'x' } }],
    [{ ok: true }],
    [{ ok: true, data: 1, extra: 1 }],
  ])('rejects the response %j', (result) => {
    expect(decodeCoreReply(reply(result)).ok).toBe(false);
  });
});
