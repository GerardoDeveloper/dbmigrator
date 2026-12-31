// Partes del protocolo que comparten los dos canales enmarcados (012 T003, FR-005): marca y tope de trama, sobre con
// versión propia y decodificación que mira la versión antes que el resto.
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import {
  decodeVersioned,
  FRAME_MAGIC,
  MAX_FRAME_PAYLOAD_BYTES,
  PROTOCOL_ERROR_CODES,
  versionedEnvelope,
} from '@engine-host/protocol';

const Ping = versionedEnvelope(7, 'Ping', z.strictObject({}));
const ID = '0190a3b4-0000-7000-8000-000000000001';

describe('framing constants', () => {
  it('uses 0xFF "DBM" as magic: a byte that never starts UTF-8 text', () => {
    expect(FRAME_MAGIC).toEqual([0xff, 0x44, 0x42, 0x4d]);
    expect(new TextDecoder().decode(Uint8Array.from(FRAME_MAGIC.slice(1)))).toBe('DBM');
  });

  it('caps a frame payload at 16 MiB', () => {
    expect(MAX_FRAME_PAYLOAD_BYTES).toBe(16_777_216);
  });
});

describe('versionedEnvelope and decodeVersioned', () => {
  it('accepts a message of its own version', () => {
    const message = { protocolVersion: 7, messageId: ID, type: 'Ping', payload: {} };

    expect(decodeVersioned(Ping, 7, message)).toEqual({ ok: true, value: message });
  });

  it('rejects another version before looking at the rest', () => {
    expect(decodeVersioned(Ping, 7, { protocolVersion: 1, junk: true })).toEqual({
      ok: false,
      error: { code: PROTOCOL_ERROR_CODES.unsupportedVersion },
    });
  });

  it('rejects an extra field in the envelope', () => {
    expect(decodeVersioned(Ping, 7, { protocolVersion: 7, messageId: ID, type: 'Ping', payload: {}, x: 1 })).toEqual({
      ok: false,
      error: { code: PROTOCOL_ERROR_CODES.invalidMessage },
    });
  });
});
