// SIGTERM en core con procesos reales (001 T043, §26.6): el cierre de sesión o el apagado del sistema en Linux cierra
// como un `Shutdown`: una sola vez, con 0, sin dejar a `engine` vivo y con la carpeta de datos libre. Vale también si
// la señal llega a todo el grupo (engine la recibe a la vez), si llega dos veces y si llega durante el arranque. Los core
// de corta vida corren con `runBounded` (L-018).
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { afterEach, describe, expect, it } from 'vitest';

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

const SIGTERM_ON_LISTEN = fileURLToPath(new URL('../../../support/sigterm-on-listen.ts', import.meta.url));

const running: Sidecar[] = [];

afterEach(() => {
  for (const sidecar of running.splice(0)) sidecar.kill();
});

function longLived(dir: string, preloads: readonly string[] = []): Sidecar {
  const sidecar = new Sidecar(CORE_ENTRY, coreArgs(ENGINE_ENTRY, dir), preloads);
  running.push(sidecar);
  return sidecar;
}

// Un core de corta vida sobre la carpeta: 0 si la tomó (estaba libre), 2 si no.
function nextCoreStatus(dir: string): number | null {
  return runBounded(process.execPath, ['--import', SIDECAR_HOOKS, CORE_ENTRY, ...coreArgs(ENGINE_ENTRY, dir)], {
    env: {},
    timeoutMs: 15_000,
  }).status;
}

async function ready(sidecar: Sidecar): Promise<void> {
  await sidecar.send({
    protocolVersion: 1,
    messageId: crypto.randomUUID(),
    type: 'Request',
    payload: { channel: 'app:getInfo', request: {} },
  });
  const reply = decodeCoreReply(await sidecar.nextMessage());
  if (!(reply.ok && reply.value.type === 'Response')) throw new Error('core no contestó');
}

// PID de los hijos directos de un proceso (Linux).
function childrenOf(pid: number): number[] {
  const text = readFileSync(`/proc/${String(pid)}/task/${String(pid)}/children`, 'utf8').trim();
  return text === '' ? [] : text.split(/\s+/u).map(Number);
}

const alive = (pid: number): boolean => existsSync(`/proc/${String(pid)}`);

describe('core on SIGTERM', () => {
  // Categoría: ciclo de vida. La señal sola a core: cierra engine, la App DB y la carpeta, y sale con 0.
  it('closes like a Shutdown: exit 0, engine stopped and the folder free', async () => {
    const dir = freshDataDir();
    const core = longLived(dir);
    await ready(core);
    const engines = childrenOf(core.pid);
    expect(engines).toHaveLength(1);

    process.kill(core.pid, 'SIGTERM');

    expect(await core.waitExit()).toEqual({ code: 0, signal: null });
    expect(engines.filter(alive)).toEqual([]);
    expect(core.stderr).not.toContain('core shutdown step');
    expect(nextCoreStatus(dir)).toBe(0);
  });

  // Categoría: concurrencia. Cierre de sesión: la señal llega a todo el grupo, engine también la recibe y muere solo;
  // el cierre de core termina igual.
  it('still closes with 0 when engine receives the same SIGTERM', async () => {
    const dir = freshDataDir();
    const core = longLived(dir);
    await ready(core);

    process.kill(-core.pid, 'SIGTERM');

    expect(await core.waitExit()).toEqual({ code: 0, signal: null });
    expect(nextCoreStatus(dir)).toBe(0);
  });

  // Categoría: idempotencia. Una segunda señal no mata a core a mitad del cierre ni lo repite.
  it('closes once when SIGTERM arrives twice', async () => {
    const dir = freshDataDir();
    const core = longLived(dir);
    await ready(core);

    process.kill(core.pid, 'SIGTERM');
    process.kill(core.pid, 'SIGTERM');

    expect(await core.waitExit()).toEqual({ code: 0, signal: null });
    expect(core.stderr).not.toContain('core shutdown step');
    expect(nextCoreStatus(dir)).toBe(0);
  });

  // Categoría: estado. La señal llega mientras core todavía carga, con stdin abierto (sin la señal, core seguiría vivo):
  // sale con 0, con el canal cerrado limpio y la carpeta libre.
  it('closes with 0 when SIGTERM arrives during startup', async () => {
    const dir = freshDataDir();
    const core = longLived(dir, [SIGTERM_ON_LISTEN]);

    expect(await core.waitExit()).toEqual({ code: 0, signal: null });
    expect(await core.framing).toBe('ok');
    expect(core.stderr).not.toContain('core startup');
    expect(nextCoreStatus(dir)).toBe(0);
  });
});
