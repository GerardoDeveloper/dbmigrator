// Pruebas adversariales de core y engine empaquetados (001 T021, test-breaker): el paquete corre desde una carpeta con
// espacios, acentos combinantes y emoji; core abre la App DB y aplica sus migraciones desde el paquete; engine registra
// con pino en su archivo, atiende todos los comandos que llegan juntos antes de `Shutdown`, sale con 0 al cerrarse
// stdin, con 1 y un `FatalError` ante una trama rota, y su vigía empaquetado mata el proceso si el padre no es el
// esperado. Pocos procesos (L-015): cada uno con el tope de `Sidecar` y matando el grupo al terminar.
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import Sqlite from 'better-sqlite3';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { decodeCoreReply } from '@main/shell-protocol';

import { bundleSidecars } from '../../../scripts/sidecar-bundle/build.ts';
import { coreArgs, Sidecar } from '../../support/sidecar-process.ts';
import { REPO_ROOT } from '../tooling/fixture-tree.ts';

// Nombre difícil: espacios, «ñ» precompuesta, una «o» con tilde combinante (NFD), un emoji y un apóstrofo.
const HARD_NAME = 'Instalación de prueba ño\u0301 🚀 d\'x';
// Cantidad de comandos que llegan en una sola escritura antes del `Shutdown`: ninguno se puede perder.
const QUEUED_COMMANDS = 5;

const temps: string[] = [];
const running: Sidecar[] = [];
let bundleDir: string;

// Carpeta de salida con nombre difícil y node_modules al lado, como quedará junto al Node del sidecar.
async function bundleInHardPath(): Promise<string> {
  const home = join(mkdtempSync(join(tmpdir(), 'dbm-bundle-adv-')), HARD_NAME);
  temps.push(home);
  mkdirSync(home, { recursive: true });
  symlinkSync(join(REPO_ROOT, 'node_modules'), join(home, 'node_modules'));
  const outDir = join(home, 'backend');
  const result = await bundleSidecars({ root: REPO_ROOT, outDir });
  if (!result.ok) throw new Error(`${result.error.code}: ${result.error.detail}`);
  return outDir;
}

function hardDir(prefix: string): string {
  const dir = join(mkdtempSync(join(tmpdir(), prefix)), HARD_NAME);
  temps.push(dir);
  mkdirSync(dir, { recursive: true });
  return dir;
}

function start(entry: string, args: readonly string[]): Sidecar {
  const sidecar = new Sidecar(entry, args, { hooks: false });
  running.push(sidecar);
  return sidecar;
}

const envelope = (type: string, payload: unknown) => ({
  protocolVersion: 1,
  messageId: crypto.randomUUID(),
  type,
  payload,
});

// Una trama con el formato del canal pero con el número mágico equivocado: el canal la trata como rota.
function corruptFrame(): Uint8Array {
  const bytes = new Uint8Array(16);
  bytes.fill(0xff);
  return bytes;
}

beforeAll(async () => {
  bundleDir = await bundleInHardPath();
});

afterEach(() => {
  for (const sidecar of running.splice(0)) sidecar.kill();
});

afterAll(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('bundled core from a path with spaces, combining marks and emoji', () => {
  it('opens the App DB with better-sqlite3 and applies the bundled migrations', async () => {
    const dataDir = hardDir('dbm-bundle-data-');
    const core = start(join(bundleDir, 'core.js'), coreArgs(join(bundleDir, 'engine.js'), dataDir));
    const request = envelope('Request', { channel: 'app:getInfo', request: {} });
    await core.send(request);
    const reply = decodeCoreReply(await core.nextMessage());
    await core.send(envelope('Shutdown', {}));

    expect(reply.ok && reply.value.payload).toMatchObject({ requestId: request.messageId, result: { ok: true } });
    expect(await core.waitExit()).toEqual({ code: 0, signal: null });
    expect(await core.framing).toBe('ok');
    const db = new Sqlite(join(dataDir, 'dbmigrator.db'), { readonly: true });
    try {
      const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").pluck().all();
      expect(tables).toEqual(expect.arrayContaining(['settings', 'drafts']));
    } finally {
      db.close();
    }
  });
});

describe('bundled engine and the stdin close', () => {
  it('handles every command queued before Shutdown, logs them with pino and exits with 0', async () => {
    const logsDir = hardDir('dbm-bundle-logs-');
    const engine = start(join(bundleDir, 'engine.js'), [
      `--parent-pid=${String(process.pid)}`,
      `--logs-dir=${logsDir}`,
    ]);
    // Todos los comandos y el `Shutdown` salen seguidos, sin esperar respuesta: llegan en el mismo trozo de stdin.
    const sends = Array.from({ length: QUEUED_COMMANDS }, () => engine.send(envelope('Pause', {})));
    await Promise.all([...sends, engine.send(envelope('Shutdown', {}))]);

    expect(await engine.waitExit()).toEqual({ code: 0, signal: null });
    expect(await engine.framing).toBe('ok');
    const logs = readdirSync(logsDir).filter((file) => file.startsWith('engine-'));
    const text = readFileSync(join(logsDir, logs[0] ?? 'missing'), 'utf8');
    expect(text).toContain('"process":"engine"');
    expect(text.split('engine command ignored: no run in progress')).toHaveLength(QUEUED_COMMANDS + 1);
  });

  it('exits with 0 when core closes stdin without Shutdown', async () => {
    const engine = start(join(bundleDir, 'engine.js'), [`--parent-pid=${String(process.pid)}`]);
    engine.closeInput();

    expect(await engine.waitExit()).toEqual({ code: 0, signal: null });
    expect(await engine.framing).toBe('ok');
  });

  it('answers a broken frame with a FatalError and exits with 1, not with a crash', async () => {
    const engine = start(join(bundleDir, 'engine.js'), [`--parent-pid=${String(process.pid)}`]);
    engine.sendRaw(corruptFrame());
    // El latido sale al arrancar: se saltean los Heartbeat hasta la primera trama que no lo es.
    let fatal = await engine.nextMessage();
    while (typeof fatal === 'object' && fatal !== null && 'type' in fatal && fatal.type === 'Heartbeat') {
      fatal = await engine.nextMessage();
    }

    expect(fatal).toMatchObject({ type: 'FatalError' });
    expect(await engine.waitExit()).toEqual({ code: 1, signal: null });
    expect(engine.stderr).toContain('engine channel failed');
    expect(engine.stderr).not.toMatch(/ERR_STREAM|Unhandled|at file:/);
  });

  it('kills itself with SIGKILL from the bundled watchdog when its parent is not the expected one', async () => {
    // El padre real es el proceso de la prueba; cualquier otro PID hace disparar el vigía en la primera lectura.
    const engine = start(join(bundleDir, 'engine.js'), [`--parent-pid=${String(process.pid + 1)}`]);

    expect(await engine.waitExit()).toEqual({ code: null, signal: 'SIGKILL' });
  });
});
