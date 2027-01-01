// Pruebas adversariales de core y engine como procesos reales (012 T002 y T003, FR-005, FR-006; test-breaker): una
// dependencia que escribe en stdout al importarse, stderr cerrado por el padre, canarios en el entorno de core y en los
// mensajes, y un engine que no existe. Todo con tope (los del arnés) y sin dejar procesos: `kill` mata el grupo.
import { readFileSync } from 'node:fs';

import { afterEach, describe, expect, it } from 'vitest';

import { decodeCoreReply } from '@main/shell-protocol';

import { IMPORT_NOISE } from '../../support/import-noise.ts';
import { CORE_ENTRY, coreArgs, ENGINE_ENTRY, engineArgs, Sidecar, type SidecarExtra } from '../../support/sidecar-process.ts';

const IMPORT_NOISE_PRELOAD = new URL('../../support/import-noise.ts', import.meta.url).pathname;
const CANARY = 'canary-7f3a9c-secret';

const running: Sidecar[] = [];
function start(entry: string, args: readonly string[] = [], extra: SidecarExtra = {}): Sidecar {
  const sidecar = new Sidecar(entry, args, extra);
  running.push(sidecar);
  return sidecar;
}
afterEach(() => {
  for (const sidecar of running.splice(0)) sidecar.kill();
});

const envelope = (type: string, payload: unknown) => ({
  protocolVersion: 1,
  messageId: crypto.randomUUID(),
  type,
  payload,
});

// Hijos directos de un proceso, leídos de /proc. /proc es solo de Linux (como `environ` y `cmdline` más abajo): la
// etapa de Windows necesita su equivalente (por ejemplo, la lista de procesos y su entorno por la API del SO) para
// correr estas mismas aserciones. La prueba no se saltea en ninguna plataforma: donde falte /proc, falla.
function childrenOf(pid: number): number[] {
  const text = readFileSync(`/proc/${String(pid)}/task/${String(pid)}/children`, 'utf8').trim();
  return text === '' ? [] : text.split(' ').map(Number);
}

describe('sidecars adversarial: stdout belongs to the protocol from the first byte', () => {
  it('engine: a dependency that writes to process.stdout while being imported does not break the channel', async () => {
    const engine = start(ENGINE_ENTRY, engineArgs(), { preloads: [IMPORT_NOISE_PRELOAD] });
    await engine.send(envelope('Shutdown', {}));
    await engine.waitExit();

    // FR-005 (a): todo lo que no es protocolo va a stderr; el canal termina sano.
    expect(await engine.framing).toBe('ok');
    expect(engine.stderr).toContain(IMPORT_NOISE);
  });

  it('core: a dependency that writes to process.stdout while being imported does not break the channel', async () => {
    const core = start(CORE_ENTRY, coreArgs(), { preloads: [IMPORT_NOISE_PRELOAD] });
    await core.send(envelope('Shutdown', {}));
    await core.waitExit();

    expect(await core.framing).toBe('ok');
  });
});

describe('sidecars adversarial: parent closes the stderr pipe', () => {
  it('engine keeps serving and exits 0 on Shutdown when nobody reads its stderr', async () => {
    const engine = start(ENGINE_ENTRY, engineArgs());
    await engine.nextMessage();
    engine.closeStderr();
    // Pause sin Run se ignora con un aviso en stderr: la escritura da EPIPE.
    await engine.send(envelope('Pause', {}));
    await engine.send(envelope('Pause', {}));
    await engine.send(envelope('Shutdown', {}));

    expect(await engine.waitExit()).toEqual({ code: 0, signal: null });
  });

  it('core keeps serving and exits 0 on Shutdown when nobody reads its stderr', async () => {
    const core = start(CORE_ENTRY, coreArgs());
    core.closeStderr();
    // Un canal desconocido se avisa con warn en stderr.
    await core.send(envelope('Request', { channel: 'nope:unknown', request: {} }));
    const reply = decodeCoreReply(await core.nextMessage());
    await core.send(envelope('Shutdown', {}));

    expect(reply.ok).toBe(true);
    expect(await core.waitExit()).toEqual({ code: 0, signal: null });
  });
});

describe('sidecars adversarial: canaries (FR-006, NC-012.9)', () => {
  it('no canary from core env reaches engine env or argv, and no message content reaches stderr', async () => {
    const core = start(CORE_ENTRY, coreArgs(), {
      env: { DBM_SECRET_PASSWORD: CANARY, NODE_OPTIONS: `--title=${CANARY}`, PATH: '/usr/bin:/bin', TMPDIR: '/tmp' },
    });
    await core.send(envelope('Request', { channel: `x:${CANARY}`, request: { password: CANARY } }));
    await core.nextMessage();
    await core.send(envelope('Request', { channel: 'app:getInfo', request: { password: CANARY } }));
    await core.nextMessage();
    const [engine] = childrenOf(core.pid);
    expect(engine).toBeDefined();
    const environ = readFileSync(`/proc/${String(engine)}/environ`, 'utf8');
    const cmdline = readFileSync(`/proc/${String(engine)}/cmdline`, 'utf8');
    // Un mensaje inválido con el canario rompe el canal: tampoco puede aparecer en stderr.
    core.sendRaw(
      new Uint8Array([
        0xff,
        0x44,
        0x42,
        0x4d,
        0,
        0,
        0,
        30,
        ...new TextEncoder().encode(`{"x":"${CANARY}"}`.padEnd(30)),
      ]),
    );
    expect(await core.waitExit()).toEqual({ code: 1, signal: null });

    expect(environ).not.toContain(CANARY);
    expect(
      environ
        .split('\0')
        .filter(Boolean)
        .map((entry) => entry.split('=')[0]),
    ).toEqual(['TMPDIR']);
    expect(cmdline).not.toContain(CANARY);
    expect(core.stderr).not.toContain(CANARY);
  });
});

describe('sidecars adversarial: engine that does not exist', () => {
  it('core still answers and exits 0 on Shutdown when engine-entry points nowhere', async () => {
    const core = start(CORE_ENTRY, coreArgs('/nonexistent/engine.ts'));
    await core.send(envelope('Request', { channel: 'app:getInfo', request: {} }));
    const reply = decodeCoreReply(await core.nextMessage());
    await core.send(envelope('Shutdown', {}));

    expect(reply.ok && reply.value.type === 'Response' && reply.value.payload.result.ok).toBe(true);
    expect(await core.waitExit()).toEqual({ code: 0, signal: null });
  });
});
