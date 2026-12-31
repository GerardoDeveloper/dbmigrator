// Procesos huérfanos (012 T005, FR-008, L-004, ADR-0008) con core y engine reales: engine con el bucle de eventos
// bloqueado no lee ni el Shutdown ni el cierre de su stdin. Si core cierra, lo mata con SIGKILL dentro de los 2 s; si
// core muere con SIGKILL, el vigía de process.ppid en el worker_thread de engine lo mata. Un engine sano muere por el
// cierre de su stdin y una salida normal no espera el plazo. Todo con tope y sin dormir para medir: la espera de que un
// proceso ajeno desaparezca consulta /proc (Linux, como las demás pruebas de proceso; un zombi cuenta como muerto,
// porque en un contenedor sin init nadie lo recoge) y `afterEach` mata el grupo entero, así no quedan procesos aunque la
// prueba falle. El bloqueo usa Atomics.wait, sin gastar CPU, para no depender de cuántos núcleos libres haya.
import { readFileSync } from 'node:fs';

import { afterEach, describe, expect, it } from 'vitest';

import { ENGINE_WATCH } from '../../support/engine-watch.ts';
import { EXIT_CLOCK } from '../../support/exit-clock.ts';
import {
  CORE_ENTRY,
  coreArgs,
  ENGINE_ENTRY,
  engineArgs,
  EXIT_CLOCK_PRELOAD,
  Sidecar,
} from '../../support/sidecar-process.ts';

const ENGINE_HANG = new URL('../../support/engine-hang.ts', import.meta.url).pathname;
const ENGINE_READY = new URL('../../support/engine-ready.ts', import.meta.url).pathname;
// FR-008: con stdin cerrado, el proceso termina en 2 s como máximo.
const EXIT_DEADLINE_MS = 2000;
// SC-002 (ADR-0008): ningún hijo sigue vivo 5 s después de matar a su padre. Es tope, no medición.
const ORPHAN_CAP_MS = 5000;
const POLL_MS = 20;

const running: Sidecar[] = [];
function start(entry: string, args: readonly string[], preloads: readonly string[] = []): Sidecar {
  const sidecar = new Sidecar(entry, args, preloads);
  running.push(sidecar);
  return sidecar;
}
afterEach(() => {
  for (const sidecar of running.splice(0)) sidecar.kill();
});

// Vivo si /proc lo tiene y no es un zombi (estado Z: terminó y espera que lo recojan).
function alive(pid: number): boolean {
  let stat: string;
  try {
    stat = readFileSync(`/proc/${String(pid)}/stat`, 'utf8');
  } catch {
    return false;
  }
  // El estado va después del nombre entre paréntesis, que puede tener espacios.
  return stat.slice(stat.lastIndexOf(')') + 2, stat.lastIndexOf(')') + 3) !== 'Z';
}

// Espera, con tope, a que el proceso deje de estar vivo. Devuelve si murió dentro del tope.
async function gone(pid: number): Promise<boolean> {
  const deadline = performance.now() + ORPHAN_CAP_MS;
  while (alive(pid)) {
    if (performance.now() > deadline) return false;
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
  return true;
}

// El pid de engine, cuando su vigía ya está en línea (lo avisa la precarga por el stderr de core).
async function enginePid(core: Sidecar): Promise<number> {
  return Number.parseInt(await core.waitStderrLine(`${ENGINE_WATCH} `), 10);
}

function exitClock(sidecar: Sidecar): number {
  const prefix = `${EXIT_CLOCK} ${String(sidecar.pid)} `;
  const line = sidecar.stderr.split('\n').find((entry) => entry.startsWith(prefix));
  if (line === undefined) throw new Error(`core no midió su salida\n${sidecar.stderr}`);
  return Number.parseFloat(line.slice(prefix.length));
}

describe('orphans: engine with a blocked event loop', () => {
  it('core kills it and still exits with 0 within 2 s when its stdin closes', async () => {
    const core = start(CORE_ENTRY, coreArgs(), [ENGINE_HANG, EXIT_CLOCK_PRELOAD]);
    const engine = await enginePid(core);
    // Un pedido antes del cierre: el reloj de salida mide desde la última lectura con datos.
    await core.send({
      protocolVersion: 1,
      messageId: crypto.randomUUID(),
      type: 'Request',
      payload: { channel: 'app:getInfo', request: {} },
    });
    await core.nextMessage();
    core.closeInput();

    expect(await core.waitExit()).toEqual({ code: 0, signal: null });
    expect(exitClock(core)).toBeLessThan(EXIT_DEADLINE_MS);
    expect(core.stderr).toContain('engine did not stop in time: killed');
    expect(alive(engine)).toBe(false);
  });

  it('dies through its parent watchdog when core is killed with SIGKILL', async () => {
    const core = start(CORE_ENTRY, coreArgs(), [ENGINE_HANG]);
    const engine = await enginePid(core);
    process.kill(core.pid, 'SIGKILL');

    expect(await core.waitProcessExit()).toEqual({ code: null, signal: 'SIGKILL' });
    expect(await gone(engine)).toBe(true);
  });
});

describe('orphans: healthy engine', () => {
  it('dies by the end of its stdin when core is killed with SIGKILL', async () => {
    const core = start(CORE_ENTRY, coreArgs(), [ENGINE_READY]);
    const engine = await enginePid(core);
    process.kill(core.pid, 'SIGKILL');

    expect(await core.waitProcessExit()).toEqual({ code: null, signal: 'SIGKILL' });
    expect(await gone(engine)).toBe(true);
  });

  it('stops on its own on a normal close: core neither waits the grace period nor kills it', async () => {
    const core = start(CORE_ENTRY, coreArgs(), [ENGINE_READY]);
    const engine = await enginePid(core);
    core.closeInput();

    expect(await core.waitExit()).toEqual({ code: 0, signal: null });
    expect(core.stderr).not.toContain('engine did not stop in time');
    expect(core.stderr).not.toContain('engine parent watchdog stopped');
    expect(alive(engine)).toBe(false);
  });
});

describe('engine parent watchdog', () => {
  it('kills engine at once when its parent is already not the expected one (parent died before the watchdog)', async () => {
    // El padre real es el proceso de la prueba; se le pasa otro PID, como si core hubiera muerto antes de arrancar.
    const engine = start(ENGINE_ENTRY, engineArgs(process.ppid));

    expect(await engine.waitProcessExit()).toEqual({ code: null, signal: 'SIGKILL' });
  });

  it('rejects a missing or malformed parent pid with code 2, without echoing it', async () => {
    const missing = start(ENGINE_ENTRY, []);
    const malformed = start(ENGINE_ENTRY, ['--parent-pid=12x34']);

    expect(await missing.waitExit()).toEqual({ code: 2, signal: null });
    expect(await malformed.waitExit()).toEqual({ code: 2, signal: null });
    expect(malformed.stderr).toContain('engine startup rejected');
    expect(malformed.stderr).not.toContain('12x34');
  });
});
