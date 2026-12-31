// lib/framing contra los vectores dorados compartidos (001 FR-028, T054; 012 FR-005): cada flujo de
// tests/golden/framing.json se decodifica en las cargas y el error esperados, y las cargas de un flujo sin error se
// escriben con exactamente sus bytes. Los mismos vectores los leen los enmarcadores de Go y Java.
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { FrameDecoder, FrameFormat } from '@lib/framing';

import { readGoldenSet } from '../../../support/golden.ts';

import { concatBytes } from './frames.ts';

// Versión del juego contra la que se escribió esta suite.
const FRAMING_VERSION = 1;

const hex = z.string().regex(/^(?:[0-9a-f]{2})*$/u);
const framingVector = z.strictObject({
  name: z.string(),
  input: z.strictObject({ magic: hex, maxPayloadBytes: z.int().min(0), stream: hex }),
  expected: z.strictObject({
    payloads: z.array(hex),
    error: z.enum(['FRAME_BAD_MAGIC', 'FRAME_TOO_LARGE', 'FRAME_TRUNCATED']).nullable(),
  }),
});

const vectors = readGoldenSet('framing', FRAMING_VERSION).vectors.map((vector) => framingVector.parse(vector));

function fromHex(text: string): Uint8Array {
  return Uint8Array.from(Buffer.from(text, 'hex'));
}

function toHex(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('hex');
}

// Decodifica el flujo entero de una vez y devuelve las cargas y el primer error.
function decode(format: FrameFormat, stream: Uint8Array): { payloads: string[]; error: string | null } {
  const decoder = new FrameDecoder(format);
  const payloads: string[] = [];
  decoder.push(stream);
  for (;;) {
    const next = decoder.next();
    if (!next.ok) return { payloads, error: next.error.code };
    if (next.value === undefined) break;
    payloads.push(toHex(next.value));
  }
  const finish = decoder.finish();
  return { payloads, error: finish.ok ? null : finish.error.code };
}

// Escribe las cargas con la cabecera del formato, como lo hace FrameWriter.
function encode(format: FrameFormat, payloads: readonly string[]): string {
  const parts = payloads.flatMap((payload) => {
    const header = format.header(fromHex(payload).length);
    if (!header.ok) throw new Error(header.error.code);
    return [header.value, fromHex(payload)];
  });
  return toHex(concatBytes(parts));
}

describe('lib/framing golden vectors', () => {
  it.each(vectors.map((vector) => [vector.name, vector] as const))('decodes «%s»', (_name, vector) => {
    const format = new FrameFormat(fromHex(vector.input.magic), vector.input.maxPayloadBytes);

    expect(decode(format, fromHex(vector.input.stream))).toEqual(vector.expected);
  });

  it.each(vectors.filter((vector) => vector.expected.error === null).map((vector) => [vector.name, vector] as const))(
    'encodes «%s» to the same bytes',
    (_name, vector) => {
      const format = new FrameFormat(fromHex(vector.input.magic), vector.input.maxPayloadBytes);

      expect(encode(format, vector.expected.payloads)).toBe(vector.input.stream);
    },
  );
});
