// test-breaker de 001 T043 con procesos reales (historia 6 escenario 1): dos core sobre la misma carpeta de datos cuando
// la carpeta llega por otra ruta, y si `engine` hereda el descriptor de la App DB y la deja tomada tras la muerte de
// core. Los core de corta vida corren con
// `runBounded` (L-018). Las que fallan por un defecto real quedan en rojo.
import { readdirSync, readFileSync, readlinkSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { APP_DB_FILE_NAME } from '@main/lifecycle/startup';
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

async function ready(sidecar: Sidecar): Promise<void> {
  await sidecar.send(envelope('Request', { channel: 'app:getInfo', request: {} }));
  const reply = decodeCoreReply(await sidecar.nextMessage());
  if (!(reply.ok && reply.value.type === 'Response')) throw new Error('core no contestó');
}

// Código de la única trama de un core de corta vida, o `none`.
function startupCode(stdout: string): string {
  const start = stdout.indexOf('{');
  if (start < 0) return 'none';
  const decoded = decodeCoreReply(JSON.parse(stdout.slice(start)));
  return decoded.ok && decoded.value.type === 'StartupFailed' ? decoded.value.payload.code : 'other';
}

// PID de los hijos directos de un proceso (Linux).
function childrenOf(pid: number): number[] {
  const text = readFileSync(`/proc/${String(pid)}/task/${String(pid)}/children`, 'utf8').trim();
  return text === '' ? [] : text.split(/\s+/u).map(Number);
}

// A dónde apuntan los descriptores abiertos de un proceso (Linux).
function openFiles(pid: number): string[] {
  const dir = `/proc/${String(pid)}/fd`;
  return readdirSync(dir).flatMap((fd) => {
    try {
      return [readlinkSync(join(dir, fd))];
    } catch {
      return [];
    }
  });
}

describe('a second core on the same folder reached by another path', () => {
  // Categoría: rutas. La misma carpeta por un enlace simbólico es la misma instancia.
  it('refuses a second core that reaches the same folder through a symbolic link', async () => {
    const dir = freshDataDir();
    const alias = join(freshDataDir(), 'alias');
    symlinkSync(dir, alias);
    const first = longLived(dir);
    await ready(first);

    const second = shortLived(alias);

    expect({ status: second.status, code: startupCode(second.stdout) }).toEqual({
      status: 2,
      code: 'already_running',
    });
  });
});

describe('engine and the data folder of core', () => {
  // Categoría: seguridad / recuperación. `engine` no hereda los descriptores de la App DB (ni su `-wal` o `-shm`).
  it('does not inherit the App DB descriptors', async () => {
    const dir = freshDataDir();
    const core = longLived(dir);
    await ready(core);

    const engines = childrenOf(core.pid);
    expect(engines).toHaveLength(1);
    const files = openFiles(engines[0] ?? 0);

    expect(files.filter((file) => file.includes(APP_DB_FILE_NAME))).toEqual([]);
  });

  // Categoría: recuperación tras caída. Con core muerto por SIGKILL y su engine todavía vivo, la App DB ya está libre.
  it('frees the App DB when core is killed even if its engine is still alive', async () => {
    const dir = freshDataDir();
    const core = longLived(dir);
    await ready(core);
    expect(childrenOf(core.pid)).toHaveLength(1);

    // Solo core: su engine sigue vivo hasta que su vigilancia del padre lo termine (012 FR-008).
    process.kill(core.pid, 'SIGKILL');
    await core.waitProcessExit();
    const next = shortLived(dir);

    expect({ status: next.status, code: startupCode(next.stdout) }).toEqual({ status: 0, code: 'none' });
  });
});
