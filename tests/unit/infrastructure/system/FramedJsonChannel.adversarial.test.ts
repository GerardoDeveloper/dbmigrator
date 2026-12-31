// Pruebas adversariales del canal JSON enmarcado (012 FR-005, NC-012.6; test-breaker): UTF-8 inválido, claves de
// prototipo, JSON profundo, mensajes que no se pueden serializar, fuentes que se rompen y consumidores que lanzan. El
// contrato del puerto es `Promise<Result<…>>`: un error esperado vuelve como valor, nunca como excepción.
import { PassThrough } from 'node:stream';

import { describe, expect, it } from 'vitest';

import { decodeEngineCommand, FRAME_MAGIC, type EngineCommand } from '@engine-host/protocol';
import { FramedJsonChannel } from '@infrastructure/system/FramedJsonChannel';
import { FrameFormat } from '@lib/framing';

const format = new FrameFormat(FRAME_MAGIC, 1024 * 1024);
const idle = (): AbortSignal => new AbortController().signal;

function frame(payload: Uint8Array): Uint8Array {
  const header = format.header(payload.length);
  if (!header.ok) throw new Error('carga de prueba demasiado grande');
  const out = new Uint8Array(header.value.length + payload.length);
  out.set(header.value, 0);
  out.set(payload, header.value.length);
  return out;
}

// Canal de engine (comandos de core) sobre una tubería en memoria que la prueba llena a mano.
function engineSide(): { channel: FramedJsonChannel<EngineCommand, unknown>; wire: PassThrough; out: PassThrough } {
  const wire = new PassThrough();
  const out = new PassThrough();
  return {
    wire,
    out,
    channel: new FramedJsonChannel({ input: wire, output: out, format, decode: decodeEngineCommand }),
  };
}

async function listenOnce(bytes: Uint8Array): Promise<unknown> {
  const { channel, wire } = engineSide();
  wire.end(bytes);
  return channel.listen(() => 'continue', idle());
}

const utf8 = (text: string): Uint8Array => new TextEncoder().encode(text);

describe('FramedJsonChannel adversarial: hostile payloads', () => {
  it.each([
    ['overlong slash', [0x7b, 0xc0, 0xaf, 0x7d]],
    ['CESU-8 lone surrogate', [0x22, 0xed, 0xa0, 0x80, 0x22]],
    ['truncated multibyte', [0x22, 0xe2, 0x82, 0x22]],
    ['NUL only', [0x00]],
  ])('rejects invalid UTF-8 or JSON (%s) with CHANNEL_INVALID_JSON', async (_name, bytes) => {
    expect(await listenOnce(frame(Uint8Array.from(bytes)))).toEqual({
      ok: false,
      error: { code: 'CHANNEL_INVALID_JSON' },
    });
  });

  it('rejects a Shutdown carrying __proto__ without polluting Object.prototype', async () => {
    const text = `{"protocolVersion":1,"messageId":"0190a3b4-0000-7000-8000-000000000001","type":"Shutdown","payload":{},"__proto__":{"polluted":"yes"}}`;
    expect(await listenOnce(frame(utf8(text)))).toEqual({ ok: false, error: { code: 'CHANNEL_INVALID_MESSAGE' } });
    expect(({} as Record<string, unknown>)['polluted']).toBeUndefined();
  });

  it('survives deeply nested JSON (200k levels) as an invalid message, not as a crash', async () => {
    const depth = 200_000;
    const text = `{"protocolVersion":1,"messageId":"0190a3b4-0000-7000-8000-000000000001","type":"Shutdown","payload":${'['.repeat(depth)}${']'.repeat(depth)}}`;
    const result = await listenOnce(frame(utf8(text)));
    expect(result).toMatchObject({ ok: false });
  });

  it('an empty payload (L = 0) is invalid JSON, not an empty message', async () => {
    expect(await listenOnce(frame(new Uint8Array(0)))).toEqual({
      ok: false,
      error: { code: 'CHANNEL_INVALID_JSON' },
    });
  });
});

describe('FramedJsonChannel adversarial: errors must come back as values', () => {
  it('send() of a message that JSON cannot encode resolves to an error instead of throwing', async () => {
    const { channel } = engineSide();
    // Un `bigint` (filas de un Run, §números) o un ciclo: JSON.stringify lanza TypeError.
    const outcome = await Promise.resolve()
      .then(() => channel.send({ rows: 1n }, idle()))
      .then((value) => ({ settled: 'resolved' as const, value }))
      .catch((error: unknown) => ({ settled: 'rejected' as const, error }));

    expect(outcome.settled).toBe('resolved');
  });

  it('send() never throws synchronously (the port returns a Promise<Result>)', () => {
    const { channel } = engineSide();
    const cyclic: Record<string, unknown> = {};
    cyclic['self'] = cyclic;
    let threw = false;
    try {
      void channel.send(cyclic, idle()).catch(() => undefined);
    } catch {
      threw = true;
    }
    expect(threw).toBe(false);
  });

  it('listen() resolves with a failure code when the input pipe errors (EIO, ECONNRESET)', async () => {
    const { channel, wire } = engineSide();
    const listening = channel
      .listen(() => 'continue', idle())
      .then((value) => ({ settled: 'resolved' as const, value }))
      .catch((error: unknown) => ({ settled: 'rejected' as const, error }));
    wire.write(frame(utf8('{')).subarray(0, 3));
    wire.destroy(new Error('read ECONNRESET'));

    expect((await listening).settled).toBe('resolved');
  });
});
