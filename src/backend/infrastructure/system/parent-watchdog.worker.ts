// Hilo vigía del padre de `engine` (012 FR-008, L-004, ADR-0008). Corre en un `worker_thread`: compara cada 250 ms el
// `process.ppid` actual con el PID de `core` que recibió al arrancar y, si cambió (el padre murió y el SO lo reasignó a
// `init` o a un subreaper), mata al proceso entero con SIGKILL. Un `process.exit` desde acá solo terminaría el hilo; la
// señal alcanza al proceso aunque el bucle de eventos principal esté bloqueado. En Windows el `ppid` no cambia cuando
// el padre muere, así que nunca dispara: ahí lo cubre el *job object* del shell.
// Sin imports de la app: el hilo arranca sin los ganchos ni las precargas de `engine` (`execArgv: []`). Se empaqueta
// como entrada propia de esbuild (001 T021) con este mismo nombre, al lado de `engine.js` (ver `ParentWatchdog.ts`).
import { isMainThread, workerData } from 'node:worker_threads';

/** Marca del `workerData` del vigía: solo un hilo lanzado con ella corre el vigía al cargar este módulo. */
export const WATCHDOG_ROLE = 'dbm-parent-watchdog';

/** Período de la comprobación. Con 250 ms el proceso muere bien dentro de los 2 s de FR-008. */
export const PARENT_POLL_MS = 250;

// Máximo que acepta `setInterval` (2^31 - 1 ms, entero de 32 bits con signo); por encima Node usa 1 ms.
const MAX_TIMER_PERIOD_MS = 2_147_483_647;

/** Lo que el vigía recibe al arrancar: el PID que tiene que seguir siendo su padre y el período. */
export interface WatchdogConfig {
  readonly parentPid: number;
  readonly pollMs: number;
}

/** Lo que el vigía mira y hace sobre el proceso. En producción, `process.ppid` y SIGKILL al propio PID. */
export interface ParentProbe {
  readonly currentParent: () => number;
  readonly killProcess: () => void;
}

/** Temporizador repetitivo; devuelve cómo cortarlo. */
export type PollTimer = (periodMs: number, tick: () => void) => () => void;

/**
 * Compara el padre actual con el esperado y mata el proceso si cambió. Devuelve si el padre sigue siendo el mismo.
 * Complejidad: O(1).
 */
export function checkParent(expectedParent: number, probe: ParentProbe): boolean {
  if (probe.currentParent() === expectedParent) return true;
  probe.killProcess();
  return false;
}

/**
 * Comprueba ya (el padre pudo morir antes de que arrancara el hilo) y después en cada período, hasta el primer cambio.
 * Complejidad: O(1) por período.
 */
export function watchParent(config: WatchdogConfig, probe: ParentProbe, timer: PollTimer): void {
  if (!checkParent(config.parentPid, probe)) return;
  const cancel = timer(config.pollMs, () => {
    if (!checkParent(config.parentPid, probe)) cancel();
  });
}

/** Valida el `workerData` recibido; `undefined` si no tiene la forma del vigía. */
export function parseWatchdogConfig(data: unknown): WatchdogConfig | undefined {
  if (typeof data !== 'object' || data === null) return undefined;
  const { parentPid, pollMs } = data as { readonly parentPid?: unknown; readonly pollMs?: unknown };
  if (!isPositiveInteger(parentPid) || !isPositiveInteger(pollMs)) return undefined;
  // Node lleva a 1 ms todo período mayor que su máximo: el vigía leería `ppid` sin pausa.
  if (pollMs > MAX_TIMER_PERIOD_MS) return undefined;
  return { parentPid, pollMs };
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function isWatchdogThread(data: unknown): boolean {
  return typeof data === 'object' && data !== null && (data as { readonly role?: unknown }).role === WATCHDOG_ROLE;
}

function runWatchdogThread(data: unknown): void {
  const config = parseWatchdogConfig(data);
  // Un error sin capturar termina el hilo; `engine` lo ve como vigía perdido y no sigue sin vigilancia.
  if (config === undefined) throw new Error('WATCHDOG_INVALID_CONFIG');
  const probe: ParentProbe = {
    currentParent: () => process.ppid,
    killProcess: () => {
      process.kill(process.pid, 'SIGKILL');
    },
  };
  watchParent(config, probe, (periodMs, tick) => {
    const handle = setInterval(tick, periodMs);
    return () => {
      clearInterval(handle);
    };
  });
}

// Solo en el hilo lanzado por `ParentWatchdog.ts`: importarlo desde otro hilo (las pruebas) no arranca nada.
if (!isMainThread && isWatchdogThread(workerData)) runWatchdogThread(workerData);
