// engine como proceso real (012 T002 y T003, FR-005): late por stdout enmarcado, termina con 0 ante Shutdown o el cierre
// de stdin, sale con 1 y FatalError ante una trama ajena, y una escritura extra a process.stdout no rompe el canal.
import { afterEach, describe, expect, it } from 'vitest';

import { decodeEngineEvent, PROTOCOL_VERSION } from '@engine-host/protocol';

import { ENGINE_ENTRY, engineArgs, Sidecar, STDOUT_NOISE_PRELOAD } from '../../support/sidecar-process.ts';
import { STDOUT_NOISE } from '../../support/stdout-noise.ts';

const running: Sidecar[] = [];

function engine(preloads: readonly string[] = []): Sidecar {
  const sidecar = new Sidecar(ENGINE_ENTRY, engineArgs(), preloads);
  running.push(sidecar);
  return sidecar;
}

afterEach(() => {
  for (const sidecar of running.splice(0)) sidecar.kill();
});

const shutdown = { protocolVersion: PROTOCOL_VERSION, messageId: crypto.randomUUID(), type: 'Shutdown', payload: {} };

describe('engine process', () => {
  it('sends a valid Heartbeat at start and exits with 0 on Shutdown', async () => {
    const sidecar = engine();
    const first = decodeEngineEvent(await sidecar.nextMessage());
    await sidecar.send(shutdown);

    expect(first.ok && first.value.type).toBe('Heartbeat');
    expect(await sidecar.waitExit()).toEqual({ code: 0, signal: null });
    expect(await sidecar.framing).toBe('ok');
  });

  it('exits with 0 when its stdin closes', async () => {
    const sidecar = engine();
    await sidecar.nextMessage();
    sidecar.closeInput();

    expect(await sidecar.waitExit()).toEqual({ code: 0, signal: null });
  });

  it('keeps the protocol intact when something writes to process.stdout', async () => {
    const sidecar = engine([STDOUT_NOISE_PRELOAD]);
    await sidecar.nextMessage();
    await sidecar.send(shutdown);

    expect(await sidecar.waitExit()).toEqual({ code: 0, signal: null });
    expect(await sidecar.framing).toBe('ok');
    expect(sidecar.stderr).toContain(STDOUT_NOISE);
  });

  it('reports a foreign frame with FatalError and exits with 1, without resynchronizing', async () => {
    const sidecar = engine();
    await sidecar.nextMessage();
    sidecar.sendRaw(new TextEncoder().encode('hello'));
    await sidecar.send(shutdown);
    const messages: unknown[] = [];
    for (;;) {
      const message = decodeEngineEvent(await sidecar.nextMessage());
      if (message.ok && message.value.type === 'FatalError') {
        messages.push(message.value.payload);
        break;
      }
    }

    expect(messages).toEqual([{ code: 'FRAME_BAD_MAGIC' }]);
    expect(await sidecar.waitExit()).toEqual({ code: 1, signal: null });
  });
});
