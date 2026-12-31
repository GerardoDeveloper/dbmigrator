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
 * Compara el padre actual con el esperado y mata el proceso si cambió.
 *
 * Porqué: en Linux, cuando `core` muere, el SO reasigna a `engine` a `init` o a un subreaper. Ese cambio de `ppid` es la
 * señal de que `core` ya no existe. Matar al proceso (no solo al hilo) evita que `engine` siga sin control.
 *
 * Efectos: llama a `probe.killProcess` solo si el padre cambió; si no, no hace E/S. Complejidad: O(1) tiempo y memoria.
 *
 * @param expectedParent - PID de `core` que tiene que seguir siendo el padre de `engine`.
 * @param probe - Lectura del padre actual y la forma de matar el proceso.
 * @returns `true` si el padre sigue siendo el esperado; `false` si cambió (y ya se pidió matar el proceso).
 */
export function checkParent(expectedParent: number, probe: ParentProbe): boolean {
  if (probe.currentParent() === expectedParent) return true;
  probe.killProcess();
  return false;
}

/**
 * Comprueba el padre al arrancar y después en cada período, hasta el primer cambio.
 *
 * Porqué: se comprueba antes de la primera espera. Si `core` murió entre que lo lanzó y que el hilo arrancó, el primer
 * período ya no lo vería; esta comprobación inicial lo cubre.
 *
 * Contrato: al detectar el cambio, se cancela el temporizador y se mata el proceso. Después de eso, no vuelve a
 * comprobar.
 *
 * Efectos: crea un temporizador repetitivo a través de `timer` y lo cancela al primer cambio. Complejidad: O(1) tiempo y
 * memoria por período.
 *
 * @param config - PID esperado del padre y período de la comprobación.
 * @param probe - Lectura del padre actual y la forma de matar el proceso.
 * @param timer - Temporizador repetitivo; devuelve la función que lo cancela.
 */
export function watchParent(config: WatchdogConfig, probe: ParentProbe, timer: PollTimer): void {
  if (!checkParent(config.parentPid, probe)) return;
  const cancel = timer(config.pollMs, () => {
    if (!checkParent(config.parentPid, probe)) cancel();
  });
}

/**
 * Valida el `workerData` que recibió el hilo y devuelve la configuración tipada.
 *
 * Porqué: `workerData` llega como `unknown`. Validarlo acá evita que un dato mal formado llegue a `process.ppid` o a un
 * temporizador con período inválido.
 *
 * Contrato: `parentPid` y `pollMs` son enteros positivos y seguros, y `pollMs` no supera el máximo de `setInterval`.
 *
 * Errores: devuelve `undefined` si la forma no es válida; no lanza. No cita el valor recibido.
 *
 * Efectos: ninguno; no hace E/S. Complejidad: O(1) tiempo y memoria.
 *
 * @param data - Lo que recibió el hilo en `workerData`; puede tener cualquier forma.
 * @returns La configuración validada, o `undefined` si no sirve para el vigía.
 */
export function parseWatchdogConfig(data: unknown): WatchdogConfig | undefined {
  if (typeof data !== 'object' || data === null) return undefined;
  const { parentPid, pollMs } = data as { readonly parentPid?: unknown; readonly pollMs?: unknown };
  if (!isPositiveInteger(parentPid) || !isPositiveInteger(pollMs)) return undefined;
  // Node lleva a 1 ms todo período mayor que su máximo: el vigía leería `ppid` sin pausa.
  if (pollMs > MAX_TIMER_PERIOD_MS) return undefined;
  return { parentPid, pollMs };
}

/**
 * Indica si `value` es un entero positivo, seguro para un número de PID o de milisegundos.
 *
 * Porqué: `Number.isSafeInteger` descarta fracciones, `NaN` y valores por encima de 2^53, que no se pueden comparar
 * con exactitud contra `process.ppid`.
 *
 * Efectos: ninguno. Complejidad: O(1) tiempo y memoria.
 *
 * @param value - Valor a comprobar; puede ser de cualquier tipo.
 * @returns `true` si es un entero positivo seguro.
 */
function isPositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

/**
 * Indica si `data` lleva la marca del vigía, es decir, si el hilo fue lanzado para vigilar y no por otra razón.
 *
 * Porqué: el módulo se puede importar desde otro hilo (por ejemplo, en las pruebas). Solo un hilo con esta marca arranca
 * el vigía al cargar el archivo.
 *
 * Efectos: ninguno. Complejidad: O(1) tiempo y memoria.
 *
 * @param data - Lo que recibió el hilo en `workerData`.
 * @returns `true` si `data` tiene el rol `WATCHDOG_ROLE`.
 */
function isWatchdogThread(data: unknown): boolean {
  return typeof data === 'object' && data !== null && (data as { readonly role?: unknown }).role === WATCHDOG_ROLE;
}

/**
 * Arranca el vigía dentro del hilo: valida la configuración y compara el padre cada `pollMs`.
 *
 * Porqué: el hilo es el único lugar donde `process.ppid` y `process.kill` apuntan al proceso `engine` entero y no al
 * hilo. Un `process.exit` desde acá solo cerraría el hilo.
 *
 * Errores: lanza `Error('WATCHDOG_INVALID_CONFIG')` si `data` no tiene la forma esperada. Como es un error sin capturar,
 * termina el hilo, y `ParentWatchdog.ts` avisa a `startEngineHost`, que sale con `ENGINE_WATCHDOG_LOST`.
 *
 * Efectos: crea un temporizador (`setInterval`) en el hilo; puede terminar el proceso con SIGKILL. Complejidad: O(1)
 * tiempo y memoria.
 *
 * @param data - Lo que recibió el hilo en `workerData`.
 * @throws {Error} Con el mensaje `WATCHDOG_INVALID_CONFIG` si `data` no tiene la forma esperada. Es un error de
 * arranque del hilo: no se atrapa acá, para que el hilo termine y `engine` lo vea como vigía perdido.
 */
function runWatchdogThread(data: unknown): void {
  const config = parseWatchdogConfig(data);
  // Un error sin capturar termina el hilo; `engine` lo ve como vigía perdido y no sigue sin vigilancia.
  if (config === undefined) throw new Error('WATCHDOG_INVALID_CONFIG');
  const probe: ParentProbe = {
    /**
     * Devuelve el PID del padre actual de este proceso.
     *
     * Porqué: en Linux cambia cuando el padre muere y el SO reasigna el proceso. En Windows no cambia, por eso el vigía no
     * dispara ahí (lo cubre el job object del shell).
     *
     * @returns El `ppid` que ve el proceso en este momento.
     */
    currentParent: () => process.ppid,
    /**
     * Mata al proceso `engine` entero con SIGKILL, aunque su bucle principal esté bloqueado.
     *
     * Porqué: la señal la entrega el SO al proceso, no al hilo. Así se corta incluso lo que el bucle principal ya no
     * puede atender (L-004).
     *
     * Efectos: envía SIGKILL al propio PID. No vuelve: el proceso termina. Complejidad: O(1) tiempo y memoria.
     */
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
