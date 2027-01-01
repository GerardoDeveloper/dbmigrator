// Sobre shell ⇄ core (012 FR-005, NC-012.5): Request y Shutdown del shell, Response de core con el requestId del pedido;
// versión propia, campos estrictos y rechazos solo con código.
import { describe, expect, it } from 'vitest';

import { PROTOCOL_ERROR_CODES } from '@engine-host/protocol';
import {
  decodeCoreReply,
  decodeShellCommand,
  SHELL_PROTOCOL_VERSION,
  STARTUP_FAILURE_CODES,
  STARTUP_FAILURE_CONDITIONS,
} from '@main/shell-protocol';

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

describe('StartupFailed', () => {
  const failed = (payload: unknown): unknown => ({
    protocolVersion: 1,
    messageId: OTHER,
    type: 'StartupFailed',
    payload,
  });

  it.each(STARTUP_FAILURE_CODES.map((code) => [code]))('accepts the closed code %s', (code) => {
    const message = failed({ code });

    expect(decodeCoreReply(message)).toEqual({ ok: true, value: message });
  });

  it('keeps the closed list stable: the shell maps each code to its own dialog text', () => {
    expect(STARTUP_FAILURE_CODES).toEqual([
      'invalid_arguments',
      'unsupported_platform',
      'already_running',
      'data_dir_unavailable',
      'app_db_newer',
      'app_db_damaged',
      'app_db_migration_failed',
      'app_db_unavailable',
      'internal',
    ]);
  });

  it.each(STARTUP_FAILURE_CONDITIONS.map((condition) => [condition]))(
    'accepts the condition %s next to the step, which it never replaces',
    (condition) => {
      const message = failed({ code: 'app_db_migration_failed', condition });

      expect(decodeCoreReply(message)).toEqual({ ok: true, value: message });
    },
  );

  it('keeps the closed list of conditions stable', () => {
    expect(STARTUP_FAILURE_CONDITIONS).toEqual(['no_space', 'no_permission']);
  });

  it.each([
    ['a condition as the code', failed({ code: 'no_space' })],
    ['a condition outside the list', failed({ code: 'app_db_unavailable', condition: 'locked' })],
    ['a condition without a code', failed({ condition: 'no_permission' })],
    ['a code outside the list', failed({ code: 'SQLITE_FULL' })],
    ['free text next to the code', failed({ code: 'internal', message: '/home/user/.local/dbmigrator.db' })],
    ['a missing code', failed({})],
  ])('rejects %s', (_case, message) => {
    expect(decodeCoreReply(message).ok).toBe(false);
  });

  it('is not something the shell can send to core', () => {
    expect(
      decodeShellCommand({ protocolVersion: 1, messageId: ID, type: 'StartupFailed', payload: { code: 'internal' } }),
    ).toEqual({ ok: false, error: { code: PROTOCOL_ERROR_CODES.invalidMessage } });
  });
});
