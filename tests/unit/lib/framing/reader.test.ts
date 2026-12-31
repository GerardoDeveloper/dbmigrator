// Lectura de tramas de lib/framing (012 FR-005): entrega cada carga al consumidor y espera su respuesta antes de pedir
// más bytes, corta con el error del consumidor o con la señal, y suelta la fuente al terminar.
import { describe, expect, it } from 'vitest';

import { readFrames, type FrameConsumer } from '@lib/framing';

import { chunksOf, concatBytes, format, frameBytes } from './frames.ts';

const OK = { ok: true, value: undefined } as const;

function collecting(signal = new AbortController().signal): { frames: number[][]; consumer: FrameConsumer<never> } {
  const frames: number[][] = [];
  return {
    frames,
    consumer: {
      signal,
      onFrame: (payload) => {
        frames.push(Array.from(payload));
        return OK;
      },
    },
  };
}

describe('readFrames', () => {
  it('delivers every frame and ends ok at a frame boundary', async () => {
    const bytes = concatBytes([frameBytes([1]), frameBytes([2, 3])]);
    const { frames, consumer } = collecting();

    expect(await readFrames(chunksOf(bytes, [1, 5, 9, 10]), format, consumer)).toEqual(OK);
    expect(frames).toEqual([[1], [2, 3]]);
  });

  it('reports FRAME_TRUNCATED when the source ends inside a frame', async () => {
    const { consumer } = collecting();

    expect(await readFrames(chunksOf(frameBytes([1, 2]).subarray(0, 9), []), format, consumer)).toEqual({
      ok: false,
      error: { code: 'FRAME_TRUNCATED' },
    });
  });

  it('stops at the first invalid frame and delivers nothing after it', async () => {
    const bytes = concatBytes([frameBytes([1]), Uint8Array.of(0x68), frameBytes([2])]);
    const { frames, consumer } = collecting();

    expect(await readFrames(chunksOf(bytes, []), format, consumer)).toEqual({
      ok: false,
      error: { code: 'FRAME_BAD_MAGIC' },
    });
    expect(frames).toEqual([[1]]);
  });

  it('stops with the error the consumer returns', async () => {
    const bytes = concatBytes([frameBytes([1]), frameBytes([2])]);
    const seen: number[][] = [];
    const result = await readFrames(chunksOf(bytes, []), format, {
      signal: new AbortController().signal,
      onFrame: (payload) => {
        seen.push(Array.from(payload));
        return { ok: false, error: { code: 'STOP' } };
      },
    });

    expect(result).toEqual({ ok: false, error: { code: 'STOP' } });
    expect(seen).toEqual([[1]]);
  });

  it('waits for an async consumer before asking the source for more bytes', async () => {
    const pulls: number[] = [];
    let handled = 0;
    async function* source(): AsyncGenerator<Uint8Array> {
      for (const payload of [[1], [2], [3]]) {
        pulls.push(handled);
        yield await Promise.resolve(frameBytes(payload));
      }
    }
    await readFrames(source(), format, {
      signal: new AbortController().signal,
      onFrame: async () => {
        await Promise.resolve();
        handled += 1;
        return OK;
      },
    });

    // Cada pedido a la fuente llega después de que el consumidor terminó con la trama anterior.
    expect(pulls).toEqual([0, 1, 2]);
  });

  it('gives up on a source that never answers when the signal aborts, and releases it', async () => {
    const controller = new AbortController();
    let returned = false;
    const hung: AsyncIterable<Uint8Array> = {
      [Symbol.asyncIterator]: () => ({
        next: () => new Promise<IteratorResult<Uint8Array>>(() => undefined),
        return: () => {
          returned = true;
          return Promise.resolve({ done: true, value: undefined });
        },
      }),
    };
    queueMicrotask(() => {
      controller.abort();
    });

    expect(await readFrames(hung, format, collecting(controller.signal).consumer)).toEqual({
      ok: false,
      error: { code: 'FRAME_ABORTED' },
    });
    expect(returned).toBe(true);
  });

  it('stops between frames of one chunk when the signal aborts inside the consumer', async () => {
    const controller = new AbortController();
    const seen: number[][] = [];
    const bytes = concatBytes([frameBytes([1]), frameBytes([2])]);
    const result = await readFrames(chunksOf(bytes, []), format, {
      signal: controller.signal,
      onFrame: (payload) => {
        seen.push(Array.from(payload));
        controller.abort();
        return OK;
      },
    });

    expect(result).toEqual({ ok: false, error: { code: 'FRAME_ABORTED' } });
    expect(seen).toEqual([[1]]);
  });

  it('accepts a source without return and one whose return rejects', async () => {
    const plain: AsyncIterable<Uint8Array> = {
      [Symbol.asyncIterator]: () => ({ next: () => Promise.resolve({ done: true, value: undefined }) }),
    };
    const rejecting: AsyncIterable<Uint8Array> = {
      [Symbol.asyncIterator]: () => ({
        next: () => Promise.resolve({ done: true, value: undefined }),
        return: () => Promise.reject(new Error('boom')),
      }),
    };

    expect(await readFrames(plain, format, collecting().consumer)).toEqual(OK);
    expect(await readFrames(rejecting, format, collecting().consumer)).toEqual(OK);
  });
});

describe('readFrames with a failing source', () => {
  it('ends with FRAME_SOURCE_FAILED, without the reason, when the source rejects', async () => {
    async function* broken(): AsyncGenerator<Uint8Array> {
      yield await Promise.resolve(frameBytes([1]));
      throw new Error('EIO secret-bytes');
    }
    const { frames, consumer } = collecting();
    const result = await readFrames(broken(), format, consumer);

    expect(result).toEqual({ ok: false, error: { code: 'FRAME_SOURCE_FAILED' } });
    expect(frames).toEqual([[1]]);
    expect(JSON.stringify(result)).not.toContain('secret-bytes');
  });

  it('ends with FRAME_SOURCE_FAILED when next() throws synchronously', async () => {
    const source: AsyncIterable<Uint8Array> = {
      [Symbol.asyncIterator]: () => ({
        next: () => {
          throw new Error('sync failure');
        },
      }),
    };

    expect(await readFrames(source, format, collecting().consumer)).toEqual({
      ok: false,
      error: { code: 'FRAME_SOURCE_FAILED' },
    });
  });

  it('stops waiting for a stuck consumer when the signal aborts, and reads nothing more', async () => {
    const controller = new AbortController();
    let pulls = 0;
    async function* counted(): AsyncGenerator<Uint8Array> {
      for (;;) {
        pulls += 1;
        yield await Promise.resolve(frameBytes([pulls]));
      }
    }
    const reading = readFrames<never>(counted(), format, {
      signal: controller.signal,
      onFrame: () => new Promise<never>(() => undefined),
    });
    await new Promise<void>((resolve) => setImmediate(resolve));
    controller.abort();

    expect(await reading).toEqual({ ok: false, error: { code: 'FRAME_ABORTED' } });
    expect(pulls).toBe(1);
  });
});
