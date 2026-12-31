// test-breaker de 012 T005: kill() del lanzador antes del arranque, después del final y repetido. Tiene que ser «sin
// efecto si ya terminó o no arrancó»: no lanza, no cambia el final ya informado y no mata a nadie más.
import { PassThrough } from 'node:stream';

import { describe, expect, it } from 'vitest';

import { ABORTED, raceAbort } from '@lib/abort';
import { launchChild } from '@infrastructure/system/ChildProcessLauncher';

const CAP_MS = 15_000;

async function bounded<T>(work: Promise<T>): Promise<T> {
  const outcome = await raceAbort(work, AbortSignal.timeout(CAP_MS));
  if (outcome === ABORTED) throw new Error(`el proceso hijo no terminó en ${String(CAP_MS)} ms`);
  return outcome;
}

function sink(): PassThrough {
  const stream = new PassThrough();
  stream.resume();
  return stream;
}

describe('LaunchedChild.kill', () => {
  it('does nothing for a program that does not exist, called before and after the spawn failure', async () => {
    const child = launchChild({ command: '/nonexistent/dbm-engine', args: [], env: {} }, sink());
    expect(() => {
      child.kill();
    }).not.toThrow();

    expect(await bounded(child.exited)).toEqual({ kind: 'spawnFailed' });
    expect(() => {
      child.kill();
    }).not.toThrow();
  });

  it('keeps the clean exit already reported when called after the child ended, and twice', async () => {
    const child = launchChild({ command: process.execPath, args: ['-e', ''], env: {} }, sink());
    const exit = await bounded(child.exited);
    child.kill();
    child.kill();

    expect(exit).toEqual({ kind: 'exited', code: 0, signal: null });
    expect(await bounded(child.exited)).toEqual(exit);
  });

  it('kills a child that ignores SIGTERM and stdin, and reports SIGKILL', async () => {
    const script =
      "process.on('SIGTERM',()=>{});process.stdin.pause();setInterval(()=>{},1e6);process.stderr.write('up')";
    const diagnostics = new PassThrough();
    const up = new Promise<void>((resolve) =>
      diagnostics.once('data', () => {
        resolve();
      }),
    );
    const child = launchChild({ command: process.execPath, args: ['-e', script], env: {} }, diagnostics);
    await bounded(up);
    child.input.end();
    child.kill();

    expect(await bounded(child.exited)).toEqual({ kind: 'exited', code: null, signal: 'SIGKILL' });
  });
});
