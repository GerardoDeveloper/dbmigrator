// core como procesos reales sobre una misma carpeta de datos (001 T041 y T043, historia 6 escenario 1): la instancia
// única es del shell (012 FR-004); si falla, el segundo core sale con 2 y un StartupFailed `already_running` sin tocar
// nada, el primero sigue atendiendo, y la carpeta queda libre tanto tras un cierre ordenado como tras un SIGKILL (el SO
// suelta el bloqueo). Los core de corta vida corren con `runBounded` (L-018): su stdin llega cerrado.
import { describe, expect, it, afterEach } from 'vitest';

import { decodeCoreReply } from '@main/shell-protocol';

import { runBounded } from '../../../support/bounded-spawn.ts';
import {
  CORE_ENTRY,
  coreArgs,
  ENGINE_ENTRY,
  freshDataDir,
  Sidecar,
  SIDECAR_HOOKS,
} from '../../../support/sidecar-process.ts';

const running: Sidecar[] = [];

afterEach(() => {
  for (const sidecar of running.splice(0)) sidecar.kill();
});

function longLived(dir: string): Sidecar {
  const sidecar = new Sidecar(CORE_ENTRY, coreArgs(ENGINE_ENTRY, dir));
  running.push(sidecar);
  return sidecar;
}

// Un core que arranca con stdin ya cerrado: si arranca, cierra en orden y sale con 0; si no, sale con 2.
function shortLived(dir: string) {
  return runBounded(process.execPath, ['--import', SIDECAR_HOOKS, CORE_ENTRY, ...coreArgs(ENGINE_ENTRY, dir)], {
    env: {},
    timeoutMs: 15_000,
  });
}

const envelope = (type: string, payload: unknown) => ({
  protocolVersion: 1,
  messageId: crypto.randomUUID(),
  type,
  payload,
});
const GET_INFO = () => envelope('Request', { channel: 'app:getInfo', request: {} });

async function answersGetInfo(sidecar: Sidecar): Promise<boolean> {
  await sidecar.send(GET_INFO());
  const reply = decodeCoreReply(await sidecar.nextMessage());
  return reply.ok && reply.value.type === 'Response' && reply.value.payload.result.ok;
}

describe('core on a data folder that another core holds', () => {
  it('exits with 2 and already_running, while the first one keeps serving and later frees the folder', async () => {
    const dir = freshDataDir();
    const first = longLived(dir);
    expect(await answersGetInfo(first)).toBe(true);

    const second = shortLived(dir);

    expect(second.status).toBe(2);
    // La única trama: su JSON va después de los 8 bytes de cabecera, que no son texto.
    expect(decodeCoreReply(JSON.parse(second.stdout.slice(second.stdout.indexOf('{'))))).toMatchObject({
      ok: true,
      value: { type: 'StartupFailed', payload: { code: 'already_running' } },
    });
    expect(second.stderr).toContain('core startup failed');
    expect(second.stderr).not.toContain(dir);
    expect(await answersGetInfo(first)).toBe(true);
    await first.send(envelope('Shutdown', {}));
    expect(await first.waitExit()).toEqual({ code: 0, signal: null });
    expect(shortLived(dir).status).toBe(0);
  });

  it('is free again after the holder is killed with SIGKILL', async () => {
    const dir = freshDataDir();
    const first = longLived(dir);
    expect(await answersGetInfo(first)).toBe(true);

    first.kill();
    await first.waitProcessExit();

    expect(shortLived(dir).status).toBe(0);
  });
});

describe('core with shell messages that arrive before startup ends', () => {
  it('answers the early request and closes with 0 on the early Shutdown', async () => {
    const core = longLived(freshDataDir());
    const request = GET_INFO();
    await core.send(request);
    await core.send(envelope('Shutdown', {}));

    const reply = decodeCoreReply(await core.nextMessage());

    expect(reply.ok && reply.value.payload).toMatchObject({ requestId: request.messageId, result: { ok: true } });
    expect(await core.waitExit()).toEqual({ code: 0, signal: null });
  });
});
