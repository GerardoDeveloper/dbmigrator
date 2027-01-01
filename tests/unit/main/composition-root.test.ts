// Composition root de core (001 T015 (a), 012 T002): startCore arma todo con DI manual, lanza un engine real con el
// mismo Node y la lista blanca de entorno, y devuelve el código de salida; argumentos inválidos o un SO no soportado
// devuelven 2 sin lanzar engine.
import { PassThrough } from 'node:stream';

import { describe, expect, it } from 'vitest';

import { FRAME_MAGIC, MAX_FRAME_PAYLOAD_BYTES } from '@engine-host/protocol';
import { FrameFormat, FrameWriter, readFrames } from '@lib/framing';
import { CORE_STARTUP_FAILED, ENGINE_ENV_ALLOWLIST, startCore, type CoreProcess } from '@main/composition-root';
import { decodeCoreReply } from '@main/shell-protocol';

import { coreArgs, SIDECAR_HOOKS } from '../../support/sidecar-process.ts';

const format = new FrameFormat(FRAME_MAGIC, MAX_FRAME_PAYLOAD_BYTES);
const HOST = { platform: 'linux', release: '6', arch: 'x64', tempDir: '/tmp' };

function proc(
  argv: readonly string[],
  host = HOST,
): { proc: CoreProcess; stdin: PassThrough; stdout: PassThrough; stderr: PassThrough } {
  const stdin = new PassThrough();
  const stdout = new PassThrough();
  const stderr = new PassThrough();
  return {
    stdin,
    stdout,
    stderr,
    proc: {
      argv,
      env: { TMPDIR: '/tmp', CANARY_SECRET: 'must-not-reach-engine' },
      execPath: process.execPath,
      execArgv: ['--import', SIDECAR_HOOKS],
      pid: process.pid,
      stdin,
      stdout,
      stderr,
      host,
    },
  };
}

function text(stream: PassThrough): () => string {
  const chunks: Buffer[] = [];
  stream.on('data', (chunk: Buffer) => chunks.push(chunk));
  return () => Buffer.concat(chunks).toString('utf8');
}

describe('startCore', () => {
  it('serves app:getInfo with a real engine and ends with 0 on Shutdown', async () => {
    const { proc: core, stdin, stdout } = proc(coreArgs());
    const replies: unknown[] = [];
    const reading = readFrames(stdout, format, {
      signal: AbortSignal.timeout(20_000),
      onFrame: (payload) => {
        replies.push(JSON.parse(new TextDecoder().decode(payload)));
        return { ok: true, value: undefined };
      },
    });
    const exit = startCore(core, AbortSignal.timeout(20_000));
    const writer = new FrameWriter(stdin, format);
    const send = (type: string, payload: unknown) =>
      writer.write(
        new TextEncoder().encode(JSON.stringify({ protocolVersion: 1, messageId: crypto.randomUUID(), type, payload })),
        AbortSignal.timeout(20_000),
      );
    await send('Request', { channel: 'app:getInfo', request: {} });
    await send('Shutdown', {});

    expect(await exit).toBe(0);
    stdout.end();
    await reading;
    const reply = decodeCoreReply(replies[0]);
    expect(reply.ok && reply.value.type === 'Response' && reply.value.payload.result).toMatchObject({ ok: true, data: { dataPaths: { temp: '/tmp' } } });
  });

  it('returns 2 and logs a fixed message on invalid arguments', async () => {
    const { proc: core, stderr } = proc(['--nope']);
    const readErr = text(stderr);

    expect(await startCore(core, new AbortController().signal)).toBe(CORE_STARTUP_FAILED);
    expect(CORE_STARTUP_FAILED).toBe(2);
    expect(readErr()).toContain('"msg":"core startup rejected"');
  });

  it('returns 2 on an unsupported platform', async () => {
    const { proc: core } = proc(coreArgs(), { ...HOST, platform: 'darwin' });

    expect(await startCore(core, new AbortController().signal)).toBe(CORE_STARTUP_FAILED);
  });

  it('allowlists only what Node needs to start, never NODE_OPTIONS', () => {
    expect(ENGINE_ENV_ALLOWLIST).toEqual(['SYSTEMROOT', 'TEMP', 'TMP', 'TMPDIR']);
    expect(ENGINE_ENV_ALLOWLIST).not.toContain('NODE_OPTIONS');
  });
});
