// Composition root de engine (001 T015 (a), 012 T002): arma el canal enmarcado sobre las tuberías dadas, el logger a
// stderr, ids UUID v7 y el temporizador real; un EPIPE en stdout no tira el proceso.
import { PassThrough } from 'node:stream';

import { describe, expect, it } from 'vitest';

import { createEngineParts } from '@engine-host/composition-root';
import { FRAME_MAGIC } from '@engine-host/protocol';

describe('createEngineParts', () => {
  it('wires a framed channel on stdout, a stderr logger and v7 message ids', async () => {
    const output = new PassThrough();
    const diagnostics = new PassThrough();
    const parts = createEngineParts({ input: new PassThrough(), output, diagnostics });
    const id = parts.nextMessageId();
    await parts.channel.send(
      { protocolVersion: 1, messageId: id, type: 'Heartbeat', payload: {} },
      AbortSignal.timeout(5_000),
    );
    parts.logger.info('hello');
    const handle = parts.timer(1_000, () => undefined);
    handle.cancel();

    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u);
    const written: unknown = output.read();
    if (!(written instanceof Uint8Array)) throw new Error('el canal no escribió en stdout');
    expect(Array.from(written.subarray(0, 4))).toEqual(FRAME_MAGIC);
    expect(String(diagnostics.read())).toContain('"process":"engine"');
    expect(() => output.emit('error', new Error('EPIPE'))).not.toThrow();
  });
});
