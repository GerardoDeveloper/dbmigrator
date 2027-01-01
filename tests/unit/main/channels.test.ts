// Canales de core (012 T002, FR-005, FR-006, 001 T043): createShellChannel deja a stdout a salvo de un EPIPE y con tope
// de listeners para los envíos pendientes; launchEngine lanza engine con el Node dado y, si ese Node no existe, lo dice
// en `exited` sin lanzar.
import { getMaxListeners } from 'node:events';
import { PassThrough } from 'node:stream';

import { describe, expect, it } from 'vitest';

import { FRAME_MAGIC, MAX_FRAME_PAYLOAD_BYTES } from '@engine-host/protocol';
import { FrameFormat } from '@lib/framing';
import { createShellChannel, launchEngine, type CoreProcess } from '@main/channels';
import { MAX_PENDING_SHELL_SENDS } from '@main/core';
import { parseCoreArgs } from '@main/core-args';

import { coreArgs, SIDECAR_HOOKS } from '../../support/sidecar-process.ts';

const format = new FrameFormat(FRAME_MAGIC, MAX_FRAME_PAYLOAD_BYTES);

function proc(execPath: string): CoreProcess {
  return {
    argv: coreArgs(),
    env: { TMPDIR: '/tmp', CANARY_SECRET: 'must-not-reach-engine' },
    execPath,
    execArgv: ['--import', SIDECAR_HOOKS],
    pid: process.pid,
    stdin: new PassThrough(),
    stdout: new PassThrough(),
    stderr: new PassThrough(),
    host: { platform: 'linux', release: '6', arch: 'x64', tempDir: '/tmp' },
  };
}

function args() {
  const parsed = parseCoreArgs(coreArgs());
  if (!parsed.ok) throw new Error('coreArgs should be valid');
  return parsed.value;
}

describe('createShellChannel', () => {
  it('survives an EPIPE on stdout and admits every pending send without a leak warning', () => {
    const core = proc(process.execPath);
    createShellChannel(core, format);

    expect(() => core.stdout.emit('error', new Error('EPIPE'))).not.toThrow();
    expect(getMaxListeners(core.stdout)).toBe(MAX_PENDING_SHELL_SENDS + 10);
  });
});

describe('launchEngine', () => {
  it('reports a Node that does not exist as spawnFailed instead of throwing', async () => {
    const engine = launchEngine(proc('/nonexistent/node'), args(), format);

    expect(await engine.exited).toEqual({ kind: 'spawnFailed' });
  });

  it('starts engine with the given Node and lets it end when its input closes', async () => {
    const engine = launchEngine(proc(process.execPath), args(), format);
    engine.closeInput();

    expect(await engine.exited).toEqual({ kind: 'exited', code: 0, signal: null });
  });

  it('kills an engine that is still running', async () => {
    const engine = launchEngine(proc(process.execPath), args(), format);
    engine.kill();

    expect(await engine.exited).toEqual({ kind: 'exited', code: null, signal: 'SIGKILL' });
  });
});
