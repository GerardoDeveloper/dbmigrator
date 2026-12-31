// Canal JSON enmarcado (012 FR-005, NC-012.6): lo enviado se lee del otro lado validado; un JSON, un UTF-8 o un mensaje
// inválido rompe el canal con un código fijo y nada de lo recibido vuelve en el error.
import { PassThrough } from 'node:stream';

import { describe, expect, it } from 'vitest';

import { FramedJsonChannel } from '@infrastructure/system/FramedJsonChannel';
import { FrameFormat } from '@lib/framing';
import type { Result } from '@shared/result';

const format = new FrameFormat([0xff, 0x44, 0x42, 0x4d], 1024);

interface Note {
  readonly n: number;
}

const decodeNote = (raw: unknown): Result<Note, { code: string }> =>
  typeof raw === 'object' && raw !== null && 'n' in raw && typeof raw.n === 'number'
    ? { ok: true, value: { n: raw.n } }
    : { ok: false, error: { code: 'BAD' } };

function pair(): { writer: FramedJsonChannel<Note, Note>; reader: FramedJsonChannel<Note, Note>; wire: PassThrough } {
  const wire = new PassThrough();
  const unused = new PassThrough();
  return {
    wire,
    writer: new FramedJsonChannel<Note, Note>({ input: unused, output: wire, format, decode: decodeNote }),
    reader: new FramedJsonChannel<Note, Note>({ input: wire, output: unused, format, decode: decodeNote }),
  };
}

function frame(payload: Uint8Array): Uint8Array {
  const header = format.header(payload.length);
  if (!header.ok) throw new Error('carga de prueba demasiado grande');
  return Uint8Array.from([...header.value, ...payload]);
}

const idle = (): AbortSignal => new AbortController().signal;

describe('FramedJsonChannel', () => {
  it('delivers what the other side sends, in order, and ends ok when the input ends', async () => {
    const { writer, reader, wire } = pair();
    await writer.send({ n: 1 }, idle());
    await writer.send({ n: 2 }, idle());
    wire.end();
    const seen: Note[] = [];

    expect(
      await reader.listen((note) => {
        seen.push(note);
        return 'continue';
      }, idle()),
    ).toEqual({ ok: true, value: undefined });
    expect(seen).toEqual([{ n: 1 }, { n: 2 }]);
  });

  it('ends ok without reading further when the handler says stop', async () => {
    const { writer, reader } = pair();
    await writer.send({ n: 1 }, idle());
    await writer.send({ n: 2 }, idle());
    const seen: Note[] = [];

    expect(
      await reader.listen((note) => {
        seen.push(note);
        return 'stop';
      }, idle()),
    ).toEqual({ ok: true, value: undefined });
    expect(seen).toEqual([{ n: 1 }]);
  });

  it.each([
    ['invalid JSON', new TextEncoder().encode('{"n":'), 'CHANNEL_INVALID_JSON'],
    ['invalid UTF-8', Uint8Array.of(0x7b, 0xc3, 0x28, 0x7d), 'CHANNEL_INVALID_JSON'],
    ['a message the decoder rejects', new TextEncoder().encode('{"secret":"hunter2"}'), 'CHANNEL_INVALID_MESSAGE'],
  ])('fails the channel on %s with only a code', async (_case, payload, code) => {
    const wire = new PassThrough();
    const channel = new FramedJsonChannel<Note, Note>({
      input: wire,
      output: new PassThrough(),
      format,
      decode: decodeNote,
    });
    wire.end(frame(payload));
    const result = await channel.listen(() => 'continue', idle());

    expect(result).toEqual({ ok: false, error: { code } });
    expect(JSON.stringify(result)).not.toContain('hunter2');
  });

  it('fails the channel on a stray text write, without resynchronizing', async () => {
    const { writer, reader, wire } = pair();
    wire.write('hello\n');
    await writer.send({ n: 1 }, idle());
    const seen: Note[] = [];

    expect(
      await reader.listen((note) => {
        seen.push(note);
        return 'continue';
      }, idle()),
    ).toEqual({
      ok: false,
      error: { code: 'FRAME_BAD_MAGIC' },
    });
    expect(seen).toEqual([]);
  });

  it('reports FRAME_TOO_LARGE when sending a message above the maximum', async () => {
    const writer = new FramedJsonChannel<Note, { pad: string }>({
      input: new PassThrough(),
      output: new PassThrough(),
      format,
      decode: decodeNote,
    });

    expect(await writer.send({ pad: 'x'.repeat(2048) }, idle())).toEqual({
      ok: false,
      error: { code: 'FRAME_TOO_LARGE' },
    });
  });
});
