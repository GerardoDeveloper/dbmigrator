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
}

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
  const exited = new Promise<ChildExit>((resolve) => {
    // Sin pid, el hijo no arrancó (ENOENT, EACCES). Un error posterior (una señal que no se pudo enviar) no es el final.
    child.on('error', () => {
      if (child.pid === undefined) resolve({ kind: 'spawnFailed' });
    });
    child.once('close', (code, signal) => {
      resolve({ kind: 'exited', code, signal });
    });
  });
  return { input: child.stdin, output: child.stdout, exited, pid: child.pid };
}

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
