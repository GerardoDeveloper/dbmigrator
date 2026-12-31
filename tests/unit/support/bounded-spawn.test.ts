// runBounded (ODD, corrida de CI 52918147002): un hijo que no termina, o un nieto que hereda su stdio, devuelve el
// control al vencer el tope con un error que nombra el comando y lo que se había escrito, y no deja a nadie vivo.
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import {
  DEFAULT_SPAWN_TIMEOUT_MS,
  runBounded,
  SpawnFailureError,
  SpawnTimeoutError,
} from '../../support/bounded-spawn.ts';

// Corto para la prueba, pero holgado para que Node arranque y lance al nieto con 2 núcleos ocupados.
const SHORT_TIMEOUT_MS = 1_500;
const VITEST_TEST_TIMEOUT_MS = 30_000;
const NODE = process.execPath;
const HANG = 'setInterval(() => {}, 1000);';

// El hijo lanza un nieto con el stdio heredado, avisa su pid y después se cuelga o termina enseguida.
const withGrandchild = (childEnd: string): string =>
  [
    "const { spawn } = require('node:child_process');",
    `const grandchild = spawn(process.execPath, ['-e', '${HANG}'], { stdio: 'inherit' });`,
    "process.stdout.write('nieto ' + grandchild.pid + '\\n');",
    "process.stderr.write('esperando al nieto\\n');",
    childEnd,
  ].join('\n');

// Un proceso zombi (Z) o en salida (X) ya no corre: lo que importa es que no siga reteniendo la tubería ni la CPU.
function isAlive(pid: number): boolean {
  try {
    const stat = readFileSync(`/proc/${String(pid)}/stat`, 'utf8');
    const state = stat.slice(stat.lastIndexOf(')') + 2, stat.lastIndexOf(')') + 3);
    return state !== 'Z' && state !== 'X';
  } catch {
    return false;
  }
}

function timeoutError(script: string): SpawnTimeoutError {
  try {
    runBounded(NODE, ['-e', script, 'marca-de-argumento'], { timeoutMs: SHORT_TIMEOUT_MS });
  } catch (error) {
    if (error instanceof SpawnTimeoutError) {
      return error;
    }
    throw error;
  }
  throw new Error('runBounded devolvió un resultado en lugar de lanzar al vencer el tope');
}

const grandchildPid = (message: string): number => Number(/nieto (\d+)/.exec(message)?.[1]);

describe('runBounded', () => {
  it('returns status, stdout and stderr of a process that ends, also with a non-zero status', () => {
    const run = runBounded(NODE, ['-e', "process.stdout.write('a'); process.stderr.write('b'); process.exit(3)"]);

    expect(run).toEqual({ status: 3, signal: null, stdout: 'a', stderr: 'b' });
  });

  it('throws naming the command, its arguments and what it wrote when the child never ends', () => {
    const error = timeoutError(
      `process.stdout.write('salida parcial\\n'); process.stderr.write('error parcial\\n'); ${HANG}`,
    );

    expect(error.message).toContain(`El proceso no terminó en ${String(SHORT_TIMEOUT_MS)} ms`);
    expect(error.message).toContain(JSON.stringify(NODE));
    expect(error.message).toContain('marca-de-argumento');
    expect(error.message).toContain('salida parcial');
    expect(error.message).toContain('error parcial');
  });

  it('kills a grandchild that inherited stdio when the hung child times out', async () => {
    const error = timeoutError(withGrandchild(HANG));
    const pid = grandchildPid(error.message);

    expect(error.message).toContain('esperando al nieto');
    expect(pid).toBeGreaterThan(0);
    await expect.poll(() => isAlive(pid)).toBe(false);
  });

  // La trampa de spawnSync: el hijo sale con 0, el nieto retiene la tubería y el resultado llega con status 0.
  it('throws instead of returning status 0 when the child exits but its grandchild keeps the pipe open', async () => {
    const error = timeoutError(withGrandchild('process.exit(0);'));
    const pid = grandchildPid(error.message);

    expect(pid).toBeGreaterThan(0);
    await expect.poll(() => isAlive(pid)).toBe(false);
  });

  it('throws when the command cannot be started, instead of returning a null status', () => {
    expect(() => runBounded('/no/existe/dbm-comando', ['x'])).toThrow(SpawnFailureError);
    expect(() => runBounded('/no/existe/dbm-comando', ['x'])).toThrow(/dbm-comando/);
  });

  it('defaults to a limit below the Vitest test timeout, so its message wins', () => {
    expect(DEFAULT_SPAWN_TIMEOUT_MS).toBeLessThan(VITEST_TEST_TIMEOUT_MS);
  });
});
