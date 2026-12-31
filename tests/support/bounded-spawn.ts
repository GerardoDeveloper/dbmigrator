// Lanzador de procesos con tope para las pruebas de herramientas (ODD, corrida de CI 52918147002): `spawnSync` sin
// `timeout` deja el hilo de Vitest bloqueado si el hijo no termina, y ni `testTimeout` puede cortarlo. Acá el hijo corre
// en su propio grupo de procesos; al vencer el tope se mata el grupo entero (también los nietos que heredaron stdio) y
// se lanza un error con el comando y lo que había escrito. Sin reintentos: un cuelgue se muestra, no se esconde.
import { spawnSync, type SpawnSyncOptionsWithStringEncoding } from 'node:child_process';

// Menor que el testTimeout de 30 s de vitest.config.ts, para que gane este mensaje y no el genérico de Vitest.
export const DEFAULT_SPAWN_TIMEOUT_MS = 20_000;
// Lo que se muestra de stdout y de stderr en el error, desde el final: lo último escrito es lo que dice dónde quedó.
const OUTPUT_TAIL_CHARS = 4_000;
// Con 1 MiB (el valor por defecto) una salida larga de Vitest cortaría al hijo con ENOBUFS.
const MAX_BUFFER_BYTES = 64 * 1024 * 1024;

export interface BoundedRun {
  readonly status: number | null;
  readonly signal: NodeJS.Signals | null;
  readonly stdout: string;
  readonly stderr: string;
}

export interface BoundedSpawnOptions {
  readonly cwd?: string;
  readonly env?: NodeJS.ProcessEnv;
  readonly timeoutMs?: number;
}

export class SpawnTimeoutError extends Error {
  override readonly name = 'SpawnTimeoutError';
}

export class SpawnFailureError extends Error {
  override readonly name = 'SpawnFailureError';
}

const errorCode = (error: unknown): unknown => (error instanceof Error && 'code' in error ? error.code : undefined);

const tail = (text: string): string => (text.length > OUTPUT_TAIL_CHARS ? `…${text.slice(-OUTPUT_TAIL_CHARS)}` : text);

const describeCommand = (command: string, args: readonly string[]): string =>
  `comando: ${JSON.stringify([command, ...args])}`;

function describeOutput(output: Pick<BoundedRun, 'stdout' | 'stderr'>): string {
  return `--- stdout ---\n${tail(output.stdout)}\n--- stderr ---\n${tail(output.stderr)}`;
}

// Mata con SIGKILL a todo el grupo cuyo líder es `pid`. ESRCH quiere decir que no quedó nadie vivo en el grupo.
function killGroup(pid: number): void {
  try {
    process.kill(-pid, 'SIGKILL');
  } catch (error) {
    if (errorCode(error) !== 'ESRCH') {
      throw error;
    }
  }
}

export function runBounded(command: string, args: readonly string[], options: BoundedSpawnOptions = {}): BoundedRun {
  const timeoutMs = options.timeoutMs ?? DEFAULT_SPAWN_TIMEOUT_MS;
  // `detached` no figura en los tipos de spawnSync, pero Node lo aplica igual que en spawn: setsid, así el hijo
  // encabeza su grupo y su sesión, sin terminal de control, y el grupo entero se puede matar. Lo prueba
  // bounded-spawn.test.ts: sin él, el nieto sobrevive.
  const spawnOptions: SpawnSyncOptionsWithStringEncoding & { readonly detached: true } = {
    cwd: options.cwd,
    env: options.env,
    encoding: 'utf8',
    detached: true,
    timeout: timeoutMs,
    killSignal: 'SIGKILL',
    maxBuffer: MAX_BUFFER_BYTES,
  };
  const result = spawnSync(command, args, spawnOptions);
  // Siempre, también si terminó bien: un nieto que quedó con el stdio heredado no sobrevive a la llamada.
  if (result.pid > 0) {
    killGroup(result.pid);
  }
  // Con ETIMEDOUT `status` puede valer 0 (el hijo terminó y un nieto retuvo la tubería) o null: nunca es un resultado.
  if (errorCode(result.error) === 'ETIMEDOUT') {
    const where = `${describeCommand(command, args)}\n${describeOutput(result)}`;
    throw new SpawnTimeoutError(`El proceso no terminó en ${String(timeoutMs)} ms y se mató su grupo.\n${where}`);
  }
  // Si no arrancó (ENOENT, EACCES), spawnSync no trae stdout ni stderr aunque los tipos digan string.
  if (result.error !== undefined) {
    throw new SpawnFailureError(
      `No se pudo correr el proceso: ${result.error.message}\n${describeCommand(command, args)}`,
    );
  }
  return { status: result.status, signal: result.signal, stdout: result.stdout, stderr: result.stderr };
}
