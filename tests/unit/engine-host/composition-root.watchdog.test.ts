// Arranque de engine con el vigía del padre (012 T005, FR-008), con un lanzador doble: el vigía arranca con el PID que
// pasó core antes de atender el canal; si se detiene, engine no sigue sin vigilancia (termina con 1 y lo registra); los
// argumentos inválidos salen con 2 sin lanzar el vigía.
import { PassThrough } from 'node:stream';

import { describe, expect, it } from 'vitest';

import { ENGINE_STARTUP_FAILED, ENGINE_WATCHDOG_LOST, startEngineHost } from '@engine-host/composition-root';

function pipes() {
  const input = new PassThrough();
  const output = new PassThrough();
  const diagnostics = new PassThrough();
  output.resume();
  const log: string[] = [];
  diagnostics.on('data', (chunk: Buffer) => log.push(chunk.toString('utf8')));
  return { input, output, diagnostics, log: () => log.join('') };
}

describe('startEngineHost', () => {
  it('starts the watchdog with the parent pid from core and ends with 0 when stdin closes', async () => {
    const io = pipes();
    const watched: number[] = [];
    const exit = startEngineHost(
      { ...io, argv: ['--parent-pid=4242'], watchParent: (pid) => watched.push(pid) },
      new AbortController().signal,
    );
    expect(watched).toEqual([4242]);
    io.input.end();

    expect(await exit).toBe(0);
    expect(io.log()).not.toContain('watchdog');
  });

  it('ends with 1 and logs it when the watchdog stops, even if core is still there', async () => {
    const io = pipes();
    let stop = (): void => undefined;
    const exit = startEngineHost(
      {
        ...io,
        argv: ['--parent-pid=4242'],
        watchParent: (_pid, onStopped) => {
          stop = onStopped;
        },
      },
      new AbortController().signal,
    );
    stop();

    expect(await exit).toBe(ENGINE_WATCHDOG_LOST);
    expect(ENGINE_WATCHDOG_LOST).not.toBe(0);
    expect(io.log()).toContain('engine parent watchdog stopped');
  });

  it('rejects invalid arguments with 2 without starting the watchdog or echoing them', async () => {
    const io = pipes();
    const watched: number[] = [];

    expect(
      await startEngineHost(
        { ...io, argv: ['--parent-pid=s3cr3t'], watchParent: (pid) => watched.push(pid) },
        new AbortController().signal,
      ),
    ).toBe(ENGINE_STARTUP_FAILED);
    expect(watched).toEqual([]);
    expect(io.log()).toContain('engine startup rejected');
    expect(io.log()).not.toContain('s3cr3t');
  });
});
