// Lanzador de procesos hijos (012 FR-005 (c), FR-006): el hijo recibe solo el entorno de la lista blanca, su stderr se
// copia entero al destino de diagnóstico y el final llega por `exited`, también si no arrancó. Cada espera tiene tope
// por señal, sin dormir.
import { PassThrough } from 'node:stream';

import { describe, expect, it } from 'vitest';

import { ABORTED, raceAbort } from '@lib/abort';
import { launchChild, minimalEnv } from '@infrastructure/system/ChildProcessLauncher';

// Tope de cada espera: corta una prueba colgada antes que el testTimeout de Vitest.
const CAP_MS = 15_000;

async function bounded<T>(work: Promise<T>): Promise<T> {
  const outcome = await raceAbort(work, AbortSignal.timeout(CAP_MS));
  if (outcome === ABORTED) throw new Error(`el proceso hijo no terminó en ${String(CAP_MS)} ms`);
  return outcome;
}

function text(stream: PassThrough): () => string {
  const chunks: Buffer[] = [];
  stream.on('data', (chunk: Buffer) => chunks.push(chunk));
  return () => Buffer.concat(chunks).toString('utf8');
}

describe('minimalEnv', () => {
  it('keeps only the allowed names that exist, never the rest', () => {
    expect(minimalEnv({ TEMP: '/t', CANARY: 'secret', TMP: undefined }, ['TEMP', 'TMP', 'MISSING'])).toEqual({
      TEMP: '/t',
    });
  });
});

describe('launchChild', () => {
  it('gives the child only the given environment and copies all of its stderr', async () => {
    const diagnostics = new PassThrough();
    const readErr = text(diagnostics);
    const script =
      "process.stderr.write('x'.repeat(200000));process.stdout.write(JSON.stringify(Object.keys(process.env).sort()))";
    const child = launchChild({ command: process.execPath, args: ['-e', script], env: { ONLY: '1' } }, diagnostics);
    const readOut = text(child.output.pipe(new PassThrough()));
    const exit = await bounded(child.exited);

    expect(exit).toEqual({ kind: 'exited', code: 0, signal: null });
    expect(JSON.parse(readOut())).toEqual(['ONLY']);
    expect(readErr()).toHaveLength(200_000);
    expect(child.pid).toBeTypeOf('number');
  });

  it('reports spawnFailed when the program does not exist', async () => {
    const child = launchChild({ command: '/nonexistent/dbm-node', args: [], env: {} }, new PassThrough());

    expect(await bounded(child.exited)).toEqual({ kind: 'spawnFailed' });
  });

  it('survives a write to a child that already exited', async () => {
    const child = launchChild({ command: process.execPath, args: ['-e', ''], env: {} }, new PassThrough());
    // La escucha va antes de esperar el final: Node destruye stdin al enterarse de la salida del hijo, y si el EOF de
    // stdout y stderr llega después, el 'close' de stdin ya pasó cuando `exited` se resuelve y nunca se vería.
    const closed = new Promise((resolve) => {
      child.input.once('close', () => {
        resolve('closed');
      });
    });
    await bounded(child.exited);
    child.input.write('late');

    expect(await bounded(closed)).toBe('closed');
  });
});

describe('launchChild with a broken diagnostics destination', () => {
  it('keeps reading the child stderr after the destination fails, so the child is not blocked', async () => {
    const diagnostics = new PassThrough();
    diagnostics.on('error', () => undefined);
    // 2 MB de stderr: más que el búfer de una tubería; sin seguir leyendo, el hijo se bloquearía.
    const script = "process.stderr.write('x'.repeat(65536), () => { process.stderr.write('y'.repeat(2000000)); })";
    const child = launchChild({ command: process.execPath, args: ['-e', script], env: {} }, diagnostics);
    child.output.resume();
    diagnostics.once('data', () => {
      diagnostics.destroy(new Error('EPIPE'));
    });

    expect(await bounded(child.exited)).toEqual({ kind: 'exited', code: 0, signal: null });
  });
});
