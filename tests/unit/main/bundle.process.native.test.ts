// core y engine empaquetados con esbuild como procesos reales (001 T021, NC-001.3; 012 FR-005 (a), FR-008): core.js
// arranca sin los ganchos de alias, contesta app:getInfo por su protocolo, registra con pino y lanza engine.js; stdout se
// toma antes de evaluar los demás módulos también dentro del paquete; y sin parent-watchdog.worker.js al lado, engine
// sale con su código de vigía perdido. Carga better-sqlite3 (core abre la App DB), por eso es *.native.test.ts. Pocos
// procesos (L-015): un core con su engine y un engine solo, todos con tope y matando el grupo al terminar.
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { Plugin } from 'esbuild';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { ENGINE_WATCHDOG_LOST } from '@engine-host/composition-root';
import { decodeCoreReply } from '@main/shell-protocol';

import { bundleSidecars } from '../../../scripts/sidecar-bundle/build.ts';
import { coreArgs, engineArgs, freshDataDir, Sidecar } from '../../support/sidecar-process.ts';
import { REPO_ROOT } from '../tooling/fixture-tree.ts';

const IMPORT_NOISE = 'bundled-import-noise-from-a-dependency\n';
// Módulo que importan los composition root de core y de engine, y no sus puntos de entrada (ver import-noise.ts).
const NOISY_MODULE = /src[\\/]backend[\\/]lib[\\/]uuid[\\/]index\.ts$/;

// Antepone al módulo una escritura en process.stdout, como una dependencia ruidosa al importarse.
const importNoise: Plugin = {
  name: 'test-import-noise',
  setup(build) {
    build.onLoad({ filter: NOISY_MODULE }, (args) => ({
      contents: `process.stdout.write(${JSON.stringify(IMPORT_NOISE)});\n${readFileSync(args.path, 'utf8')}`,
      loader: 'ts',
    }));
  },
};

const temps: string[] = [];
const running: Sidecar[] = [];

// Carpeta con node_modules al lado, como quedará junto al Node del sidecar: better-sqlite3 se carga de ahí.
function bundleHome(): string {
  const home = mkdtempSync(join(tmpdir(), 'dbm-bundle-run-'));
  temps.push(home);
  symlinkSync(join(REPO_ROOT, 'node_modules'), join(home, 'node_modules'));
  return join(home, 'backend');
}

async function bundle(plugins: readonly Plugin[]): Promise<string> {
  const outDir = bundleHome();
  const result = await bundleSidecars({ root: REPO_ROOT, outDir, plugins });
  if (!result.ok) throw new Error(`${result.error.code}: ${result.error.detail}`);
  return outDir;
}

function start(entry: string, args: readonly string[]): Sidecar {
  const sidecar = new Sidecar(entry, args, { hooks: false });
  running.push(sidecar);
  return sidecar;
}

// Línea de comandos de los hijos directos de un proceso, leída de /proc (solo Linux, como orphans.process.test.ts).
function childCommands(pid: number): string[] {
  const children = readFileSync(`/proc/${String(pid)}/task/${String(pid)}/children`, 'utf8').trim();
  if (children === '') return [];
  return children.split(' ').map((child) => readFileSync(`/proc/${child}/cmdline`, 'utf8').split('\0').join(' '));
}

const envelope = (type: string, payload: unknown) => ({
  protocolVersion: 1,
  messageId: crypto.randomUUID(),
  type,
  payload,
});

let noisyDir: string;
let cleanDir: string;

beforeAll(async () => {
  [noisyDir, cleanDir] = await Promise.all([bundle([importNoise]), bundle([])]);
});

afterEach(() => {
  for (const sidecar of running.splice(0)) sidecar.kill();
});

afterAll(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('bundled core', () => {
  it('answers app:getInfo, logs with pino, launches the bundled engine and keeps stdout for the protocol', async () => {
    const dataDir = freshDataDir();
    const engineEntry = join(noisyDir, 'engine.js');
    const core = start(join(noisyDir, 'core.js'), coreArgs(engineEntry, dataDir));
    const request = envelope('Request', { channel: 'app:getInfo', request: {} });
    await core.send(request);
    const reply = decodeCoreReply(await core.nextMessage());
    const children = childCommands(core.pid);
    await core.send(envelope('Shutdown', {}));

    expect(reply.ok && reply.value.payload).toMatchObject({
      requestId: request.messageId,
      result: { ok: true, data: { version: '0.0.0-test', secretsBackend: 'os_keystore' } },
    });
    expect(children).toEqual([expect.stringContaining(engineEntry)]);
    expect(await core.waitExit()).toEqual({ code: 0, signal: null });
    // FR-005 (a): el ruido de core y el de engine salen por stderr y el canal queda sano en los dos tramos.
    expect(await core.framing).toBe('ok');
    expect(core.stderr.split(IMPORT_NOISE)).toHaveLength(3);
    expect(core.stderr).not.toMatch(/engine channel failed|engine parent watchdog stopped|engine reported/);
    const logs = readdirSync(join(dataDir, 'logs')).filter((file) => file.startsWith('core-'));
    expect(readFileSync(join(dataDir, 'logs', logs[0] ?? 'missing'), 'utf8')).toContain('"process":"core"');
  });
});

describe('bundled engine', () => {
  it('exits with the watchdog-lost code when parent-watchdog.worker.js is not next to engine.js', async () => {
    const lonelyDir = bundleHome();
    copyDir(cleanDir, lonelyDir, (file) => file !== 'parent-watchdog.worker.js');
    const engine = start(join(lonelyDir, 'engine.js'), engineArgs());

    expect(await engine.waitExit()).toEqual({ code: ENGINE_WATCHDOG_LOST, signal: null });
    expect(engine.stderr).toContain('engine parent watchdog stopped');
  });
});

// Copia los archivos de una carpeta plana salvo los que `keep` descarta.
function copyDir(from: string, to: string, keep: (file: string) => boolean): void {
  mkdirSync(to, { recursive: true });
  for (const file of readdirSync(from).filter(keep)) copyFileSync(join(from, file), join(to, file));
}
