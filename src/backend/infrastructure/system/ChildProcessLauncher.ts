// Lanzador de procesos hijos por tuberías estándar (012 FR-005, FR-006, NC-012.6). Patrón: Adapter, porque deja a
// `node:child_process` detrás de una forma chica que usa `core` para lanzar `engine`. El hijo recibe solo el entorno que
// se le pasa (lista blanca armada por `minimalEnv`), nunca el del padre; su stderr se lee siempre (FR-005 (c)), porque
// un búfer lleno bloquearía al hijo, y se copia al destino de diagnóstico con contrapresión.
import { spawn } from 'node:child_process';
import type { Readable, Writable } from 'node:stream';

/** Qué lanzar: programa, argumentos y el entorno completo del hijo. */
export interface ChildLaunch {
  readonly command: string;
  readonly args: readonly string[];
  readonly env: Readonly<Record<string, string>>;
}

/** Cómo terminó el hijo: código o señal, o `spawnFailed` si no llegó a arrancar. */
export type ChildExit =
  | { readonly kind: 'exited'; readonly code: number | null; readonly signal: NodeJS.Signals | null }
  | { readonly kind: 'spawnFailed' };

/** Un hijo en marcha: sus tuberías del protocolo y la promesa de su final. */
export interface LaunchedChild {
  readonly input: Writable;
  readonly output: Readable;
  readonly exited: Promise<ChildExit>;
  readonly pid: number | undefined;
  /** Mata al hijo con SIGKILL (en Windows, `TerminateProcess`). Sin efecto si ya terminó o no arrancó. */
  kill(): void;
}

/**
 * Lanza un hijo con sus tres tuberías estándar y copia su stderr al destino de diagnóstico.
 *
 * Patrón: Adapter, porque deja a `node:child_process` detrás de `LaunchedChild`. Porqué: el hijo recibe solo el entorno
 * de `launch.env` (lo arma `minimalEnv`), nunca el del padre (012 FR-006).
 *
 * Contrato: `exited` se resuelve una sola vez, con el cierre del hijo o con `spawnFailed` si no llegó a arrancar. Un
 * error posterior al arranque, como una señal que no se pudo enviar, no resuelve `exited`. `kill()` envía SIGKILL:
 * `core` lo llama cuando `engine` no terminó dentro de su plazo de apagado (ver `stopEngine` en `main/core.ts`).
 *
 * Errores: un programa inexistente o sin permiso (ENOENT, EACCES) no lanza: llega como `spawnFailed` en `exited`. Un
 * EPIPE al escribir en `input` se ignora; el final del hijo lo informa `exited`.
 *
 * Efectos: crea un proceso del sistema (E/S y procesos). Su stderr se lee siempre: un búfer lleno bloquearía al hijo.
 * Se copia a `diagnostics` sin cerrarlo (`end: false`) y con contrapresión. Si `diagnostics` falla, el stderr del hijo
 * sigue leyéndose y descartándose (ver `keepDraining`); eso no cambia el resultado. Complejidad: O(1) tiempo y memoria;
 * el costo de los datos lo paga cada tubería.
 *
 * @param launch - Programa, argumentos y entorno completo del hijo.
 * @param diagnostics - Destino del stderr del hijo; no se cierra cuando el hijo termina.
 * @returns Las tuberías del protocolo, el pid (indefinido si no arrancó) y la promesa del final.
 */
export function launchChild(launch: ChildLaunch, diagnostics: Writable): LaunchedChild {
  const child = spawn(launch.command, [...launch.args], {
    env: { ...launch.env },
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
  });
  // Un EPIPE al escribir a un hijo que murió llega como evento: sin este listener tiraría abajo a `core`. El final del
  // hijo lo informa `exited`.
  child.stdin.on('error', () => undefined);
  child.stderr.pipe(diagnostics, { end: false });
  /**
   * Corta la copia del stderr del hijo al destino de diagnóstico y sigue leyéndolo para descartarlo.
   *
   * Porqué: si el destino falla (EPIPE), `pipe` lo suelta y pausa la lectura. Un stderr sin leer llena su búfer y bloquea
   * al hijo. Por eso el stderr se sigue leyendo y se descarta (012 FR-005 (c)). El hijo sigue corriendo: que el
   * diagnóstico se pierda no es una falla del canal.
   *
   * Efectos: cambia el modo de lectura de `child.stderr`; no hace E/S propia. Complejidad: O(1) tiempo y memoria.
   * Se engancha con `once` en `diagnostics` y se quita al cerrarse el hijo, así corre como mucho una vez.
   */
  const keepDraining = (): void => {
    child.stderr.unpipe(diagnostics);
    child.stderr.resume();
  };
  diagnostics.once('error', keepDraining);
  const exited = new Promise<ChildExit>((resolve) => {
    // Sin pid, el hijo no arrancó (ENOENT, EACCES). Un error posterior (una señal que no se pudo enviar) no es el final.
    child.on('error', () => {
      if (child.pid === undefined) resolve({ kind: 'spawnFailed' });
    });
    child.once('close', (code, signal) => {
      diagnostics.off('error', keepDraining);
      resolve({ kind: 'exited', code, signal });
    });
  });
  return {
    input: child.stdin,
    output: child.stdout,
    exited,
    pid: child.pid,
    /**
     * Envía SIGKILL al hijo (en Windows, `TerminateProcess`). No espera a que muera: eso lo informa `exited`.
     *
     * Porqué: SIGKILL no se puede ignorar, así que el hijo con el bucle bloqueado también termina. Sin efecto si el hijo
     * ya terminó o nunca arrancó. Errores: no lanza; una señal que no se pudo enviar llega como evento `error`, y el
     * listener de `exited` la ignora.
     *
     * Efectos: E/S de procesos (envía una señal). Complejidad: O(1) tiempo y memoria.
     */
    kill: () => {
      // Sin pid el hijo no arrancó, pero Node conserva el manejador hasta el `error`: la señal iría al pid 0 (el grupo).
      if (child.pid === undefined) return;
      // Una señal que no se pudo enviar llega como `error` y el listener de arriba la ignora: el final lo da `exited`.
      child.kill('SIGKILL');
    },
  };
}

/**
 * Copia de `parent` solo los nombres de `allowlist` que tienen valor.
 *
 * Porqué: el hijo no hereda el entorno del padre. Solo entra lo que la lista blanca nombra, así no se filtran
 * secretos del proceso (012 FR-006).
 *
 * Efectos: ninguno; no hace E/S. Complejidad: O(a) tiempo y memoria; a = largo de la lista blanca.
 *
 * @param parent - Entorno del proceso padre.
 * @param allowlist - Nombres de variables que el hijo puede recibir.
 * @returns Registro nuevo con las variables presentes; las ausentes no aparecen.
 */
export function minimalEnv(
  parent: Readonly<Record<string, string | undefined>>,
  allowlist: readonly string[],
): Record<string, string> {
  const env: Record<string, string> = {};
  for (const name of allowlist) {
    const value = parent[name];
    if (value !== undefined) env[name] = value;
  }
  return env;
}
