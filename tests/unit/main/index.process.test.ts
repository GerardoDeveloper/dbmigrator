// core como proceso real (012 T002 y T003, FR-001, FR-005): lanza engine por tuberías, contesta app:getInfo por el
// canal enmarcado del shell y, con Shutdown o el cierre de stdin, cierra engine y sale con 0 sin dejar procesos de su
// grupo. Una trama ajena sale con 1, los argumentos inválidos con 2, y el ruido en process.stdout no rompe el canal.
import { afterEach, describe, expect, it } from 'vitest';

import { FRAME_MAGIC, MAX_FRAME_PAYLOAD_BYTES } from '@engine-host/protocol';
import { FrameFormat } from '@lib/framing';
import { decodeCoreReply } from '@main/shell-protocol';

import { EXIT_CLOCK } from '../../support/exit-clock.ts';
import {
  CORE_ENTRY,
  coreArgs,
  EXIT_CLOCK_PRELOAD,
  Sidecar,
  STDOUT_NOISE_PRELOAD,
} from '../../support/sidecar-process.ts';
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

const format = new FrameFormat(FRAME_MAGIC, MAX_FRAME_PAYLOAD_BYTES);

// Varias tramas en un solo bloque de bytes, para escribirlas de una vez sin esperar a que core las lea.
function frames(messages: readonly Envelope[]): Uint8Array {
  const parts = messages.map((message) => {
    const payload = new TextEncoder().encode(JSON.stringify(message));
    const header = format.header(payload.length);
    if (!header.ok) throw new Error('mensaje de prueba demasiado grande');
    return Buffer.concat([header.value, payload]);
  });
  return Buffer.concat(parts);
}

// Pedidos de sobra para llenar la tubería de stdout (unos 64 KiB) con las respuestas cuando el shell no lee.
const FLOOD = 2000;
// FR-008: con stdin cerrado, el proceso termina en 2 s como máximo.
const EXIT_DEADLINE_MS = 2000;

// Milisegundos que midió el propio core (precarga `exit-clock`) desde su última lectura del shell hasta salir. Se mide
// adentro del sidecar para que no cuente cuánto tarda esta prueba en enterarse de la salida, que en un CI cargado varía.
function exitClock(sidecar: Sidecar): number {
  const prefix = `${EXIT_CLOCK} ${String(sidecar.pid)} `;
  const line = sidecar.stderr.split('\n').find((entry) => entry.startsWith(prefix));
  if (line === undefined) throw new Error(`core no midió su salida\n${sidecar.stderr}`);
  return Number.parseFloat(line.slice(prefix.length));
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

  it.each([
    [
      'its stdin closes',
      (sidecar: Sidecar) => {
        sidecar.closeInput();
      },
      [],
    ],
    ['Shutdown arrives', () => undefined, [envelope('Shutdown', {})]],
  ] as const)(
    'exits with 0 within 2 s when %s while the shell does not read its replies',
    async (_case, close, tail) => {
      const sidecar = core(coreArgs(), [EXIT_CLOCK_PRELOAD]);
      await sidecar.send(envelope('Request', { channel: 'app:getInfo', request: {} }));
      await sidecar.nextMessage();
      const release = sidecar.holdOutput();
      const flood = Array.from({ length: FLOOD }, () => envelope('Request', { channel: 'app:getInfo', request: {} }));
      sidecar.sendRaw(frames([...flood, ...tail]));
      close(sidecar);

      expect(await sidecar.waitProcessExit()).toEqual({ code: 0, signal: null });
      release();
      await sidecar.waitExit();
      // Desde que core leyó lo último del shell (el cierre o el Shutdown, detrás del aluvión) hasta que terminó.
      expect(exitClock(sidecar)).toBeLessThan(EXIT_DEADLINE_MS);
      expect(groupAlive(sidecar.pid)).toBe(false);
      // Los envíos pendientes están acotados: Node no ve una fuga de listeners.
      expect(sidecar.stderr).not.toContain('MaxListenersExceededWarning');
    },
  );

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
