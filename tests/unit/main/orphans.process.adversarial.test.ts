// test-breaker de 012 T005 (FR-008, ADR-0008) con core y engine reales: core muerto con SIGTERM o durante el arranque
// de engine, bucle principal bloqueado antes de que el vigía esté en línea, engine sano que sobrevive varios períodos
// del vigía con core vivo y `--parent-pid` con valores en el límite. Todo con tope; `afterEach` mata los grupos y los
// engine sueltos (que no comparten grupo con core muerto si se lo mató antes), así no quedan huérfanos.
import { readdirSync, readFileSync } from 'node:fs';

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
const ENGINE_HANG_EARLY = new URL('../../support/engine-hang-early.ts', import.meta.url).pathname;
const ENGINE_READY = new URL('../../support/engine-ready.ts', import.meta.url).pathname;
const CAP_MS = 5000;
// FR-008: con stdin cerrado, core termina en 2 s como máximo, también si engine no lee y el shell no lee stdout.
const EXIT_DEADLINE_MS = 2000;
// Pedidos de más para llenar la tubería de stdout (64 KiB) y los envíos pendientes de core con el shell sin leer.
const FLOOD_REQUESTS = 600;
const POLL_MS = 10;

const running: Sidecar[] = [];
const loose: number[] = [];
function start(entry: string, args: readonly string[], preloads: readonly string[] = []): Sidecar {
  const sidecar = new Sidecar(entry, args, preloads);
  running.push(sidecar);
  return sidecar;
}
afterEach(() => {
  for (const sidecar of running.splice(0)) sidecar.kill();
  for (const pid of loose.splice(0)) {
    try {
      process.kill(pid, 'SIGKILL');
    } catch {
      // Ya no existe: es lo esperado.
    }
  }
});

function alive(pid: number): boolean {
  let stat: string;
  try {
    stat = readFileSync(`/proc/${String(pid)}/stat`, 'utf8');
  } catch {
    return false;
  }
  return stat.slice(stat.lastIndexOf(')') + 2, stat.lastIndexOf(')') + 3) !== 'Z';
}

async function until<T>(probe: () => T | undefined, what: string): Promise<T> {
  const deadline = performance.now() + CAP_MS;
  for (;;) {
    const value = probe();
    if (value !== undefined) return value;
    if (performance.now() > deadline) throw new Error(`no pasó en ${String(CAP_MS)} ms: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}

const gone = (pid: number): Promise<true> => until(() => (alive(pid) ? undefined : true), `muere ${String(pid)}`);

// Hijos directos de un proceso, por /proc (Linux).
function children(pid: number): number[] {
  try {
    return readdirSync(`/proc/${String(pid)}/task`).flatMap((tid) =>
      readFileSync(`/proc/${String(pid)}/task/${tid}/children`, 'utf8')
        .trim()
        .split(/\s+/)
        .filter((entry) => entry !== '')
        .map(Number),
    );
  } catch {
    return [];
  }
}

async function enginePid(core: Sidecar): Promise<number> {
  const pid = Number.parseInt(await core.waitStderrLine(`${ENGINE_WATCH} `), 10);
  loose.push(pid);
  return pid;
}

const ENGINE_STATES = [
  ['blocked', ENGINE_HANG],
  ['blocked before the watchdog is online', ENGINE_HANG_EARLY],
  ['healthy', ENGINE_READY],
] as const;

describe('core stops on SIGTERM', () => {
  // Categoría: ciclo de vida. SIGTERM a core pide el cierre ordenado (§26.6): sale con 0 y engine no le sobrevive en
  // ninguno de sus tres estados (el bloqueado lo mata core pasado el plazo de gracia).
  it.each(ENGINE_STATES)('a %s engine does not outlive core', async (_case, preload) => {
    const core = start(CORE_ENTRY, coreArgs(), [preload]);
    const engine = await enginePid(core);
    process.kill(core.pid, 'SIGTERM');

    expect(await core.waitProcessExit()).toEqual({ code: 0, signal: null });
    expect(await gone(engine)).toBe(true);
  });
});

describe('core dies by SIGKILL', () => {
  // Categoría: recuperación tras caída. La muerte abrupta de core no pasa por ningún cierre: engine muere solo por su
  // vigía del padre (FR-008, ADR-0008), también con el bucle principal bloqueado antes o después de que el vigía esté en
  // línea. Es lo que cubría el caso de SIGTERM antes de que SIGTERM cerrara en orden.
  it.each(ENGINE_STATES)('a %s engine does not outlive core', async (_case, preload) => {
    const core = start(CORE_ENTRY, coreArgs(), [preload]);
    const engine = await enginePid(core);
    process.kill(core.pid, 'SIGKILL');

    expect(await core.waitProcessExit()).toEqual({ code: null, signal: 'SIGKILL' });
    expect(await gone(engine)).toBe(true);
  });
});

describe('core dies while engine is still starting', () => {
  it('a blocked engine still dies when core is killed as soon as engine is spawned', async () => {
    const core = start(CORE_ENTRY, coreArgs(), [ENGINE_HANG_EARLY]);
    // Apenas aparece el hijo: engine todavía está cargando Node, sin vigía ni canal.
    const engine = await until(() => children(core.pid)[0], 'core lanza engine');
    loose.push(engine);
    process.kill(core.pid, 'SIGKILL');

    expect(await core.waitProcessExit()).toEqual({ code: null, signal: 'SIGKILL' });
    expect(await gone(engine)).toBe(true);
  });
});

describe('engine with its main loop blocked before the watchdog is online', () => {
  it('core still kills it within its grace period when stdin closes', async () => {
    const core = start(CORE_ENTRY, coreArgs(), [ENGINE_HANG_EARLY]);
    const engine = await enginePid(core);
    core.closeInput();

    expect(await core.waitExit()).toEqual({ code: 0, signal: null });
    expect(core.stderr).toContain('engine did not stop in time: killed');
    expect(alive(engine)).toBe(false);
  });
});

describe('healthy engine with a healthy parent', () => {
  it('is not killed by its watchdog across several polls and stops with 0 on Shutdown', async () => {
    const engine = start(ENGINE_ENTRY, engineArgs());
    // Latido inmediato y el siguiente a los 2 s: entre los dos, unos 8 períodos del vigía.
    const first = await engine.nextMessage();
    const second = await engine.nextMessage();
    expect([first, second].map((message) => (message as { type: string }).type)).toEqual(['Heartbeat', 'Heartbeat']);
    await engine.send({ protocolVersion: 1, messageId: crypto.randomUUID(), type: 'Shutdown', payload: {} });

    expect(await engine.waitExit()).toEqual({ code: 0, signal: null });
    expect(engine.stderr).not.toContain('watchdog');
  });
});

describe('engine --parent-pid at the limits', () => {
  it.each([['1'], ['4194305'], ['9007199254740991']])(
    'kills engine at once with a well-formed pid that is not its parent (%s)',
    async (pid) => {
      const engine = start(ENGINE_ENTRY, [`--parent-pid=${pid}`]);

      expect(await engine.waitProcessExit()).toEqual({ code: null, signal: 'SIGKILL' });
    },
  );

  it.each([['0'], ['-1'], ['1e3'], ['0x10'], ['+5'], ['05'], ['9007199254740992'], ['\u0661\u0662'], ['']])(
    'rejects %j with code 2 before starting the watchdog',
    async (pid) => {
      const engine = start(ENGINE_ENTRY, [`--parent-pid=${pid}`]);

      expect(await engine.waitExit()).toEqual({ code: 2, signal: null });
      expect(engine.stderr).toContain('engine startup rejected');
    },
  );

  it('rejects a repeated parent pid even when both copies are its real parent', async () => {
    const engine = start(ENGINE_ENTRY, [...engineArgs(), ...engineArgs()]);

    expect(await engine.waitExit()).toEqual({ code: 2, signal: null });
  });
});

describe('worst case of the 2 s budget (FR-008)', () => {
  it('core exits within 2 s with a blocked engine and a shell that stopped reading stdout', async () => {
    const core = start(CORE_ENTRY, coreArgs(), [ENGINE_HANG, EXIT_CLOCK_PRELOAD]);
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
    core.closeInput();

    await core.waitProcessExit();
    const prefix = `${EXIT_CLOCK} ${String(core.pid)} `;
    const line = core.stderr.split('\n').find((entry) => entry.startsWith(prefix));
    expect(line).toBeDefined();
    expect(core.stderr).toContain('engine did not stop in time: killed');
    expect(Number.parseFloat(line?.slice(prefix.length) ?? 'NaN')).toBeLessThan(EXIT_DEADLINE_MS);
  });
});
