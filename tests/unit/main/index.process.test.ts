// core como proceso real (012 T002 y T003, FR-001, FR-005): lanza engine por tuberías, contesta app:getInfo por el
// canal enmarcado del shell y, con Shutdown o el cierre de stdin, cierra engine y sale con 0 sin dejar procesos de su
// grupo. Una trama ajena sale con 1, los argumentos inválidos con 2, y el ruido en process.stdout no rompe el canal.
import { afterEach, describe, expect, it } from 'vitest';

import { decodeCoreReply } from '@main/shell-protocol';

import { CORE_ENTRY, coreArgs, Sidecar, STDOUT_NOISE_PRELOAD } from '../../support/sidecar-process.ts';
import { STDOUT_NOISE } from '../../support/stdout-noise.ts';

const running: Sidecar[] = [];

function core(args = coreArgs(), preloads: readonly string[] = []): Sidecar {
  const sidecar = new Sidecar(CORE_ENTRY, args, preloads);
  running.push(sidecar);
  return sidecar;
}

afterEach(() => {
  for (const sidecar of running.splice(0)) sidecar.kill();
});

interface Envelope {
  readonly protocolVersion: number;
  readonly messageId: string;
  readonly type: string;
  readonly payload: unknown;
}

const envelope = (type: string, payload: unknown): Envelope => ({
  protocolVersion: 1,
  messageId: crypto.randomUUID(),
  type,
  payload,
});

// Dice si queda algún proceso en el grupo del sidecar (core lo encabeza; engine es parte del grupo).
function groupAlive(pid: number): boolean {
  try {
    process.kill(-pid, 0);
    return true;
  } catch {
    return false;
  }
}

describe('core process', () => {
  it('answers app:getInfo with the request id and the startup data', async () => {
    const sidecar = core();
    const request = envelope('Request', { channel: 'app:getInfo', request: {} });
    await sidecar.send(request);
    const reply = decodeCoreReply(await sidecar.nextMessage());
    await sidecar.send(envelope('Shutdown', {}));

    expect(reply.ok && reply.value.payload).toMatchObject({
      requestId: request.messageId,
      result: { ok: true, data: { version: '0.0.0-test', secretsBackend: 'os_keystore', os: { platform: 'linux' } } },
    });
    expect(await sidecar.waitExit()).toEqual({ code: 0, signal: null });
    expect(groupAlive(sidecar.pid)).toBe(false);
    expect(sidecar.stderr).not.toContain('engine did not start');
  });

  it('closes engine and exits with 0 when its stdin closes', async () => {
    const sidecar = core();
    await sidecar.send(envelope('Request', { channel: 'app:getInfo', request: {} }));
    await sidecar.nextMessage();
    sidecar.closeInput();

    expect(await sidecar.waitExit()).toEqual({ code: 0, signal: null });
    expect(groupAlive(sidecar.pid)).toBe(false);
  });

  it('keeps the shell channel intact when something writes to process.stdout', async () => {
    const sidecar = core(coreArgs(), [STDOUT_NOISE_PRELOAD]);
    await sidecar.send(envelope('Request', { channel: 'app:getInfo', request: {} }));
    const reply = decodeCoreReply(await sidecar.nextMessage());
    await sidecar.send(envelope('Shutdown', {}));

    expect(reply.ok).toBe(true);
    expect(await sidecar.waitExit()).toEqual({ code: 0, signal: null });
    expect(await sidecar.framing).toBe('ok');
    expect(sidecar.stderr).toContain(STDOUT_NOISE);
  });

  it('exits with 1 on a foreign frame and still closes engine', async () => {
    const sidecar = core();
    sidecar.sendRaw(new TextEncoder().encode('{"not":"framed"}'));

    expect(await sidecar.waitExit()).toEqual({ code: 1, signal: null });
    expect(groupAlive(sidecar.pid)).toBe(false);
    expect(sidecar.stderr).toContain('shell channel failed');
  });

  it('exits with 2 and without echoing them on invalid arguments', async () => {
    const sidecar = core(['--password=hunter2']);

    expect(await sidecar.waitExit()).toEqual({ code: 2, signal: null });
    expect(sidecar.stderr).toContain('core startup rejected');
    expect(sidecar.stderr).not.toContain('hunter2');
  });
});
