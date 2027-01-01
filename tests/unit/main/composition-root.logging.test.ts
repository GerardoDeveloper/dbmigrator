// Logs armados por los composition roots (001 T046): `core` escribe el log del renderer con lo que llega por
// `log:write` y lo vacía al apagar; `engine` con `--logs-dir` escribe su propio archivo y lo cierra al terminar.
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';

import { afterEach, describe, expect, it } from 'vitest';

import { startEngineHost } from '@engine-host/composition-root';
import { FRAME_MAGIC, MAX_FRAME_PAYLOAD_BYTES } from '@engine-host/protocol';
import { FrameFormat, FrameWriter, readFrames } from '@lib/framing';
import { startCore } from '@main/composition-root';

import { coreArgs, SIDECAR_HOOKS } from '../../support/sidecar-process.ts';

const format = new FrameFormat(FRAME_MAGIC, MAX_FRAME_PAYLOAD_BYTES);
const dirs: string[] = [];

afterEach(async () => {
  for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true });
});

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'dbm-root-logs-'));
  dirs.push(dir);
  return dir;
}

describe('core logging', () => {
  it('writes a log:write entry to the renderer file before exiting on Shutdown', async () => {
    const logs = await tempDir();
    const stdin = new PassThrough();
    const stdout = new PassThrough();
    const argv = coreArgs().map((arg) => (arg.startsWith('--logs-dir=') ? `--logs-dir=${logs}` : arg));
    const reading = readFrames(stdout, format, {
      signal: AbortSignal.timeout(20_000),
      onFrame: () => ({ ok: true, value: undefined }),
    });
    const exit = startCore(
      {
        argv,
        env: { TMPDIR: tmpdir() },
        execPath: process.execPath,
        execArgv: ['--import', SIDECAR_HOOKS],
        pid: process.pid,
        stdin,
        stdout,
        stderr: new PassThrough(),
        host: { platform: 'linux', release: '6', arch: 'x64', tempDir: tmpdir() },
      },
      AbortSignal.timeout(20_000),
    );
    const writer = new FrameWriter(stdin, format);
    const send = (type: string, payload: unknown) =>
      writer.write(
        new TextEncoder().encode(JSON.stringify({ protocolVersion: 1, messageId: crypto.randomUUID(), type, payload })),
        AbortSignal.timeout(20_000),
      );
    const entry = { event: 'unhandled-error', errorKind: 'RangeError', errorCode: -100, count: 2 };
    await send('Request', { channel: 'log:write', request: entry });
    await send('Shutdown', {});

    expect(await exit).toBe(0);
    stdout.end();
    await reading;
    const [file] = (await readdir(logs)).filter((name) => name.startsWith('renderer-'));
    expect(file).toMatch(/^renderer-\d{4}-\d{2}-\d{2}\.log$/u);
    const line: unknown = JSON.parse(await readFile(join(logs, file ?? ''), 'utf8'));
    expect(line).toMatchObject({ process: 'renderer', msg: 'renderer unhandled error', errorKind: 'RangeError' });
  });
});

describe('engine logging', () => {
  it('writes its own file when core passes --logs-dir, and closes it when stdin ends', async () => {
    const logs = await tempDir();
    const input = new PassThrough();
    const exit = startEngineHost(
      {
        argv: ['--parent-pid=4242', `--logs-dir=${logs}`],
        input,
        output: new PassThrough(),
        diagnostics: new PassThrough(),
        watchParent: (_pid, onStop) => {
          onStop();
        },
      },
      new AbortController().signal,
    );
    input.end();

    expect(await exit).toBe(1);
    const [file] = await readdir(logs);
    expect(file).toMatch(/^engine-\d{4}-\d{2}-\d{2}\.log$/u);
    expect(await readFile(join(logs, file ?? ''), 'utf8')).toContain('"msg":"engine parent watchdog stopped"');
  });
});
