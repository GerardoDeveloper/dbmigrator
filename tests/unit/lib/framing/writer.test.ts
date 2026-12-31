// Escritura de tramas de lib/framing (012 FR-005): cabecera y carga juntas, espera de `drain` cuando el destino lo
// pide (contrapresión), y errores con código si el destino se cerró, la carga excede el máximo o se cancela.
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';

import { describe, expect, it } from 'vitest';

import { FrameDecoder, FrameWriter, type FrameSink } from '@lib/framing';

import { format, frameBytes, MAX } from './frames.ts';

// Destino controlado por la prueba: `needDrain` y `open` se cambian a mano y los eventos se emiten a pedido.
class FakeSink extends EventEmitter implements FrameSink {
  readonly written: Uint8Array[] = [];
  needDrain = false;
  open = true;

  get writable(): boolean {
    return this.open;
  }

  get writableNeedDrain(): boolean {
    return this.needDrain;
  }

  write(chunk: Uint8Array): boolean {
    this.written.push(chunk);
    return !this.needDrain;
  }
}

const OK = { ok: true, value: undefined } as const;
const idle = (): AbortSignal => new AbortController().signal;

describe('FrameWriter', () => {
  it('writes the header and then the payload', async () => {
    const sink = new FakeSink();

    expect(await new FrameWriter(sink, format).write(Uint8Array.of(7, 8), idle())).toEqual(OK);
    expect(sink.written).toEqual([frameBytes([7, 8]).subarray(0, 8), Uint8Array.of(7, 8)]);
  });

  it('produces bytes that the decoder reads back', async () => {
    const stream = new PassThrough();
    await new FrameWriter(stream, format).write(Uint8Array.of(1, 2, 3), idle());
    const decoder = new FrameDecoder(format);
    const written: unknown = stream.read();
    if (!(written instanceof Uint8Array)) throw new Error('el PassThrough no tiene bytes');
    decoder.push(written);

    expect(decoder.next()).toEqual({ ok: true, value: Uint8Array.of(1, 2, 3) });
  });

  it('rejects a payload above the maximum without writing anything', async () => {
    const sink = new FakeSink();

    expect(await new FrameWriter(sink, format).write(new Uint8Array(MAX + 1), idle())).toEqual({
      ok: false,
      error: { code: 'FRAME_TOO_LARGE' },
    });
    expect(sink.written).toEqual([]);
  });

  it('waits for drain before writing when the sink asks for it', async () => {
    const sink = new FakeSink();
    sink.needDrain = true;
    const pending = new FrameWriter(sink, format).write(Uint8Array.of(1), idle());
    await Promise.resolve();
    expect(sink.written).toEqual([]);

    sink.needDrain = false;
    sink.emit('drain');

    expect(await pending).toEqual(OK);
    expect(sink.written).toHaveLength(2);
    expect(sink.listenerCount('drain') + sink.listenerCount('close') + sink.listenerCount('error')).toBe(0);
  });

  it.each(['close', 'error'])('reports FRAME_SINK_CLOSED when the sink emits %s while waiting', async (event) => {
    const sink = new FakeSink();
    sink.needDrain = true;
    const pending = new FrameWriter(sink, format).write(Uint8Array.of(1), idle());
    sink.open = false;
    sink.emit(event);

    expect(await pending).toEqual({ ok: false, error: { code: 'FRAME_SINK_CLOSED' } });
    expect(sink.written).toEqual([]);
  });

  it('reports FRAME_SINK_CLOSED on a sink that is already closed', async () => {
    const sink = new FakeSink();
    sink.open = false;

    expect(await new FrameWriter(sink, format).write(Uint8Array.of(1), idle())).toEqual({
      ok: false,
      error: { code: 'FRAME_SINK_CLOSED' },
    });
  });

  it('gives up waiting for drain when the signal aborts, and removes its listeners', async () => {
    const sink = new FakeSink();
    sink.needDrain = true;
    const controller = new AbortController();
    const pending = new FrameWriter(sink, format).write(Uint8Array.of(1), controller.signal);
    controller.abort();

    expect(await pending).toEqual({ ok: false, error: { code: 'FRAME_ABORTED' } });
    expect(sink.listenerCount('drain')).toBe(0);
  });

  it('reports FRAME_ABORTED with an already aborted signal', async () => {
    expect(await new FrameWriter(new FakeSink(), format).write(Uint8Array.of(1), AbortSignal.abort())).toEqual({
      ok: false,
      error: { code: 'FRAME_ABORTED' },
    });
  });
});
