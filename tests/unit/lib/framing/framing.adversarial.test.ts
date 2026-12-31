// Pruebas adversariales de lib/framing (012 FR-005 (b), NC-012.6; test-breaker): límites exactos del largo con el
// formato real del protocolo (16 MiB), fuentes que fallan, consumidores que no terminan, fuzzing del decodificador y
// destinos que se cierran a mitad. El README promete «errores siempre como valor» y «el tiempo máximo lo da la señal».
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { FRAME_MAGIC, MAX_FRAME_PAYLOAD_BYTES } from '@engine-host/protocol';
import { FrameDecoder, FrameFormat, FrameWriter, readFrames, type FrameSink } from '@lib/framing';

import { frameBytes } from './frames.ts';

const OK = { ok: true, value: undefined } as const;
const real = new FrameFormat(FRAME_MAGIC, MAX_FRAME_PAYLOAD_BYTES);

// Cabecera escrita a mano con el largo pedido, sin carga: el decodificador decide con la cabecera sola.
function headerOnly(length: number): Uint8Array {
  const out = new Uint8Array(FRAME_MAGIC.length + 4);
  out.set(FRAME_MAGIC, 0);
  new DataView(out.buffer).setUint32(FRAME_MAGIC.length, length, false);
  return out;
}

// Deja correr las tareas pendientes un número fijo de vueltas del bucle de eventos, sin reloj.
async function turns(count: number): Promise<void> {
  for (let index = 0; index < count; index += 1) await new Promise<void>((resolve) => setImmediate(resolve));
}

describe('lib/framing adversarial: length limits with the protocol format', () => {
  it('accepts a header with exactly 16 MiB and rejects 16 MiB + 1 before the payload arrives', () => {
    const exact = new FrameDecoder(real);
    exact.push(headerOnly(MAX_FRAME_PAYLOAD_BYTES));
    expect(exact.next()).toEqual(OK);

    const over = new FrameDecoder(real);
    over.push(headerOnly(MAX_FRAME_PAYLOAD_BYTES + 1));
    expect(over.next()).toEqual({ ok: false, error: { code: 'FRAME_TOO_LARGE' } });
    // Canal roto: el mismo error en cada llamada, sin resincronizar con una trama sana.
    expect(over.next()).toEqual({ ok: false, error: { code: 'FRAME_TOO_LARGE' } });
  });

  it('rejects the largest uint32 length without trying to allocate it', () => {
    const decoder = new FrameDecoder(real);
    decoder.push(headerOnly(0xffff_ffff));
    expect(decoder.next()).toEqual({ ok: false, error: { code: 'FRAME_TOO_LARGE' } });
  });

  it('delivers a zero-length frame as an empty payload and keeps going', () => {
    const decoder = new FrameDecoder(real);
    decoder.push(new Uint8Array([...frameBytes([], FRAME_MAGIC), ...frameBytes([7], FRAME_MAGIC)]));
    const first = decoder.next();
    expect(first.ok && first.value !== undefined && first.value.length).toBe(0);
    const second = decoder.next();
    expect(second.ok && second.value !== undefined && Array.from(second.value)).toEqual([7]);
    expect(decoder.next()).toEqual(OK);
    expect(decoder.finish()).toEqual(OK);
  });

  it('writer refuses 16 MiB + 1 and writes nothing', async () => {
    const written: Uint8Array[] = [];
    const sink: FrameSink = {
      write: (chunk) => written.push(chunk) > 0,
      writable: true,
      writableNeedDrain: false,
      once: () => undefined,
      off: () => undefined,
    };
    const writer = new FrameWriter(sink, real);
    const result = await writer.write(new Uint8Array(MAX_FRAME_PAYLOAD_BYTES + 1), new AbortController().signal);
    expect(result).toEqual({ ok: false, error: { code: 'FRAME_TOO_LARGE' } });
    expect(written).toHaveLength(0);
  });
});

// Alimenta el decodificador con los trozos y devuelve los códigos de error que fue viendo, en orden.
function failuresOf(chunks: readonly Uint8Array[]): string[] {
  const decoder = new FrameDecoder(new FrameFormat(FRAME_MAGIC, 64));
  const seen: string[] = [];
  for (const chunk of chunks) {
    decoder.push(chunk);
    seen.push(...drainCodes(decoder));
    if (seen.length > 0) break;
  }
  if (seen.length === 0) return seen;
  // Ni un trozo sano reabre el canal: la llamada siguiente y `finish` repiten el mismo código.
  decoder.push(frameBytes([1], FRAME_MAGIC));
  seen.push(...drainCodes(decoder));
  const finish = decoder.finish();
  seen.push(finish.ok ? 'ok' : finish.error.code);
  return seen;
}

function drainCodes(decoder: FrameDecoder): string[] {
  for (;;) {
    const step = decoder.next();
    if (!step.ok) return [step.error.code];
    if (step.value === undefined) return [];
  }
}

describe('lib/framing adversarial: fuzzing the decoder', () => {
  it('never throws on arbitrary bytes and, once broken, repeats the same error forever', async () => {
    await fc.assert(
      fc.property(fc.array(fc.uint8Array({ maxLength: 32 }), { maxLength: 16 }), (chunks) => {
        const seen = failuresOf(chunks);
        expect(new Set(seen).size).toBeLessThanOrEqual(1);
        expect(seen.length === 0 || seen.length === 3).toBe(true);
      }),
      { seed: 12_002, numRuns: 500 },
    );
  });
});

describe('lib/framing adversarial: failing sources and stuck consumers', () => {
  it('returns an error value (does not reject) when the source fails mid-stream', async () => {
    // Una tubería que se rompe (EIO, ECONNRESET en Windows) rechaza su `next`.
    async function* broken(): AsyncGenerator<Uint8Array> {
      yield await Promise.resolve(frameBytes([1], FRAME_MAGIC).subarray(0, 3));
      throw new Error('EIO: secret-bytes-from-the-pipe');
    }
    const outcome = await readFrames<never>(broken(), real, { signal: new AbortController().signal, onFrame: () => OK })
      .then((value) => ({ settled: 'resolved' as const, value }))
      .catch((error: unknown) => ({ settled: 'rejected' as const, error }));

    // Contrato del README: «Errores, siempre como valor y solo con código».
    expect(outcome.settled).toBe('resolved');
  });

  it('ends with FRAME_ABORTED when the signal aborts while onFrame is still pending', async () => {
    const controller = new AbortController();
    async function* oneFrame(): AsyncGenerator<Uint8Array> {
      yield await Promise.resolve(frameBytes([1], FRAME_MAGIC));
    }
    let settled: unknown;
    void readFrames<never>(oneFrame(), real, {
      signal: controller.signal,
      // Un consumidor colgado (handler que nunca contesta).
      onFrame: () => new Promise<never>(() => undefined),
    }).then((value) => {
      settled = value;
    });
    await turns(5);
    controller.abort();
    await turns(20);

    // README: «No pone plazos: el tiempo máximo lo da la señal».
    expect(settled).toEqual({ ok: false, error: { code: 'FRAME_ABORTED' } });
  });

  it('writer reports FRAME_SINK_CLOSED when the sink closes while waiting for drain', async () => {
    const listeners = new Map<string, () => void>();
    const sink = {
      write: () => true,
      writable: true,
      writableNeedDrain: true,
      once: (event: string, listener: () => void) => listeners.set(event, listener),
      off: (event: string) => listeners.delete(event),
    };
    const pending = new FrameWriter(sink, real).write(new Uint8Array([1]), new AbortController().signal);
    await turns(1);
    sink.writable = false;
    listeners.get('close')?.();

    expect(await pending).toEqual({ ok: false, error: { code: 'FRAME_SINK_CLOSED' } });
    expect(listeners.size).toBe(0);
  });
});
