// test-breaker de 001 T043 (§26.6, 012 FR-008): ataca el cierre ordenado de core por SIGTERM con procesos reales.
// SIGTERM justo después de un `Shutdown` (dos pedidos de cierre que compiten), SIGTERM con un engine que no responde y
// un shell que no lee stdout (tope de tiempo total), y una ráfaga de SIGTERM que sigue llegando durante todo el cierre.
// El tope se mide con el reloj monótono del propio core (precarga `sigterm-clock`), no con el de la prueba. Los core de
// corta vida corren con `runBounded` (L-018); `afterEach` mata los grupos que queden.
import { readFileSync } from 'node:fs';

import { afterEach, describe, expect, it } from 'vitest';

import { runBounded } from '../../../support/bounded-spawn.ts';
import { ENGINE_WATCH } from '../../../support/engine-watch.ts';
import {
  CORE_ENTRY,
  coreArgs,
  ENGINE_ENTRY,
  freshDataDir,
  Sidecar,
  SIDECAR_HOOKS,
} from '../../../support/sidecar-process.ts';

const ENGINE_HANG = new URL('../../../support/engine-hang.ts', import.meta.url).pathname;
const ENGINE_READY = new URL('../../../support/engine-ready.ts', import.meta.url).pathname;
// Prefijo de la línea de la precarga `sigterm-clock.ts` (no se importa: engancharía SIGTERM al proceso de la prueba).
const SIGTERM_CLOCK = 'sigterm-clock';
const SIGTERM_CLOCK_PRELOAD = new URL('../../../support/sigterm-clock.ts', import.meta.url).pathname;
// FR-008: el cierre entero (engine, tuberías) entra en 2 s; SIGTERM pide el mismo cierre que el cierre de stdin.
const EXIT_DEADLINE_MS = 2000;
// Pedidos de más para llenar la tubería de stdout (64 KiB) y los envíos pendientes de core con el shell sin leer.
const FLOOD_REQUESTS = 600;
// Ráfaga: muchas más señales que pasos tiene el cierre.
const SIGNAL_STORM = 500;
const NEXT_CORE_CAP_MS = 15_000;

const running: Sidecar[] = [];

afterEach(() => {
  for (const sidecar of running.splice(0)) sidecar.kill();
});

function longLived(dir: string, preloads: readonly string[]): Sidecar {
  const sidecar = new Sidecar(CORE_ENTRY, coreArgs(ENGINE_ENTRY, dir), preloads);
  running.push(sidecar);
  return sidecar;
}

// Un core de corta vida sobre la carpeta: 0 si la tomó (estaba libre), 2 si no.
function nextCoreStatus(dir: string): number | null {
  return runBounded(process.execPath, ['--import', SIDECAR_HOOKS, CORE_ENTRY, ...coreArgs(ENGINE_ENTRY, dir)], {
    env: {},
    timeoutMs: NEXT_CORE_CAP_MS,
  }).status;
}

// Vivo y no zombi (Linux): sin entrada en /proc, ya no existe.
function alive(pid: number): boolean {
  let stat: string;
  try {
    stat = readFileSync(`/proc/${String(pid)}/stat`, 'utf8');
  } catch {
    return false;
  }
  return stat.slice(stat.lastIndexOf(')') + 2, stat.lastIndexOf(')') + 3) !== 'Z';
}

async function enginePid(core: Sidecar): Promise<number> {
  return Number.parseInt(await core.waitStderrLine(`${ENGINE_WATCH} `), 10);
}

// Milisegundos que midió core entre su primer SIGTERM y su salida.
function sigtermToExitMs(core: Sidecar): number {
  const prefix = `${SIGTERM_CLOCK} ${String(core.pid)} `;
  const line = core.stderr.split('\n').find((entry) => entry.startsWith(prefix));
  return Number.parseFloat(line?.slice(prefix.length) ?? 'NaN');
}

function shutdownCommand(): unknown {
  return { protocolVersion: 1, messageId: crypto.randomUUID(), type: 'Shutdown', payload: {} };
}

// Manda SIGTERM sin parar hasta que core deja de existir; devuelve cuántas llegaron a enviarse.
function sigtermUntilGone(pid: number, max: number): number {
  let sent = 0;
  for (; sent < max; sent += 1) {
    try {
      process.kill(pid, 'SIGTERM');
    } catch {
      break;
    }
  }
  return sent;
}

describe('SIGTERM right after a Shutdown', () => {
  // Categoría: concurrencia. Dos pedidos de cierre que compiten: el `Shutdown` del shell y la señal del SO. Se cierra
  // una sola vez, con 0, sin pasos de cierre fallidos, engine detenido y la carpeta libre.
  it.each([
    ['healthy', ENGINE_READY],
    ['blocked', ENGINE_HANG],
  ])('closes once with 0 and a %s engine stopped', async (_case, preload) => {
    const dir = freshDataDir();
    const core = longLived(dir, [preload]);
    const engine = await enginePid(core);

    await core.send(shutdownCommand());
    process.kill(core.pid, 'SIGTERM');

    expect(await core.waitExit()).toEqual({ code: 0, signal: null });
    expect(alive(engine)).toBe(false);
    expect(core.stderr).not.toContain('core shutdown step');
    expect(core.stderr.split('engine did not stop in time').length).toBeLessThanOrEqual(2);
    expect(nextCoreStatus(dir)).toBe(0);
  });
});

describe('SIGTERM with an engine that does not answer (total budget)', () => {
  // Categoría: errores de dependencias / tiempo. engine con el bucle bloqueado no lee el `Shutdown`: core lo mata pasado
  // el plazo de gracia y termina dentro del tope total.
  it('exits with 0 within 2 s of the signal and kills the blocked engine', async () => {
    const dir = freshDataDir();
    const core = longLived(dir, [ENGINE_HANG, SIGTERM_CLOCK_PRELOAD]);
    const engine = await enginePid(core);

    process.kill(core.pid, 'SIGTERM');

    expect(await core.waitExit()).toEqual({ code: 0, signal: null });
    expect(core.stderr).toContain('engine did not stop in time: killed');
    expect(alive(engine)).toBe(false);
    expect(sigtermToExitMs(core)).toBeLessThan(EXIT_DEADLINE_MS);
    expect(nextCoreStatus(dir)).toBe(0);
  });

  // Categoría: peor caso. Además el shell dejó de leer stdout con cientos de respuestas pendientes: el vaciado de la
  // tubería no puede estirar el cierre más allá del tope (la salida de respaldo con `process.exit`).
  it('exits within 2 s of the signal with a blocked engine and a shell that stopped reading stdout', async () => {
    const core = longLived(freshDataDir(), [ENGINE_HANG, SIGTERM_CLOCK_PRELOAD]);
    await enginePid(core);
    core.holdOutput();
    for (let i = 0; i < FLOOD_REQUESTS; i += 1) {
      await core.send({
        protocolVersion: 1,
        messageId: crypto.randomUUID(),
        type: 'Request',
        payload: { channel: 'app:getInfo', request: {} },
      });
    }

    process.kill(core.pid, 'SIGTERM');

    const exit = await core.waitProcessExit();
    expect(exit.signal).toBeNull();
    expect(core.stderr).toContain('engine did not stop in time: killed');
    expect(sigtermToExitMs(core)).toBeLessThan(EXIT_DEADLINE_MS);
  });
});

describe('SIGTERM repeated many times', () => {
  // Categoría: idempotencia / concurrencia. La ráfaga sigue llegando mientras core cierra engine, la App DB y los logs:
  // ninguna señal mata a core a mitad del cierre ni lo repite.
  it.each([
    ['healthy', ENGINE_READY],
    ['blocked', ENGINE_HANG],
  ])('closes once with 0 and a %s engine stopped', async (_case, preload) => {
    const dir = freshDataDir();
    const core = longLived(dir, [preload]);
    const engine = await enginePid(core);

    const sent = sigtermUntilGone(core.pid, SIGNAL_STORM);

    expect(sent).toBeGreaterThan(1);
    expect(await core.waitExit()).toEqual({ code: 0, signal: null });
    expect(alive(engine)).toBe(false);
    expect(core.stderr).not.toContain('core shutdown step');
    expect(core.stderr.split('engine did not stop in time').length).toBeLessThanOrEqual(2);
    expect(nextCoreStatus(dir)).toBe(0);
  });
});
