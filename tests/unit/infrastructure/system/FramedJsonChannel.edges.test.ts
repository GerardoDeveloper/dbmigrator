// Bordes del canal JSON enmarcado (012 FR-005, NC-012.6): un BOM al inicio es JSON inválido, como en serde del lado
// Rust; un mensaje sin forma JSON vuelve como error y no como excepción; una tubería rota termina con un código fijo.
import { PassThrough } from 'node:stream';

import { describe, expect, it } from 'vitest';

import { FramedJsonChannel } from '@infrastructure/system/FramedJsonChannel';
import { FrameFormat } from '@lib/framing';
import type { Result } from '@shared/result';

const format = new FrameFormat([0xff, 0x44, 0x42, 0x4d], 1024);
const idle = (): AbortSignal => new AbortController().signal;
const accept = (raw: unknown): Result<unknown, never> => ({ ok: true, value: raw });

function frame(payload: Uint8Array): Uint8Array {
  const header = format.header(payload.length);
  if (!header.ok) throw new Error('carga de prueba demasiado grande');
  return Uint8Array.from([...header.value, ...payload]);
}

function channelOver(input: PassThrough, output = new PassThrough()): FramedJsonChannel<unknown, unknown> {
  return new FramedJsonChannel<unknown, unknown>({ input, output, format, decode: accept });
}

describe('FramedJsonChannel edges', () => {
  it('rejects a payload that starts with a UTF-8 BOM as invalid JSON', async () => {
    const wire = new PassThrough();
    const seen: unknown[] = [];
    wire.end(frame(Uint8Array.from([0xef, 0xbb, 0xbf, ...new TextEncoder().encode('{"n":1}')])));

    expect(
      await channelOver(wire).listen((message) => {
        seen.push(message);
        return 'continue';
      }, idle()),
    ).toEqual({ ok: false, error: { code: 'CHANNEL_INVALID_JSON' } });
    expect(seen).toEqual([]);
  });

  it.each([
    ['a bigint', { rows: 1n }],
    ['a cycle', ((): unknown => {
      const cyclic: Record<string, unknown> = {};
      cyclic['self'] = cyclic;
      return cyclic;
    })()],
    ['a throwing getter', Object.defineProperty({}, 'x', { enumerable: true, get: () => { throw new Error('secret'); } })],
  ])('send() of %s resolves to CHANNEL_UNENCODABLE and writes nothing', async (_name, message) => {
    const output = new PassThrough();
    const result = await channelOver(new PassThrough(), output).send(message, idle());

    expect(result).toEqual({ ok: false, error: { code: 'CHANNEL_UNENCODABLE' } });
    expect(output.read()).toBeNull();
  });

  it('ends with FRAME_SOURCE_FAILED when the input pipe errors', async () => {
    const wire = new PassThrough();
    const listening = channelOver(wire).listen(() => 'continue', idle());
    wire.destroy(new Error('read ECONNRESET'));

    expect(await listening).toEqual({ ok: false, error: { code: 'FRAME_SOURCE_FAILED' } });
  });
});
