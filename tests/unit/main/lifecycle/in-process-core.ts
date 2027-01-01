// core dentro del proceso de la prueba (001 T043): corre `startCore` sobre tuberías en memoria, con una carpeta de
// datos real, y junta lo que manda al shell y lo que escribe en stderr. Permite dejar tramas del shell en stdin (y
// hasta cerrarlo) antes de que empiece el arranque. No entra en el producto.
import { PassThrough } from 'node:stream';

import { FRAME_MAGIC, MAX_FRAME_PAYLOAD_BYTES } from '@engine-host/protocol';
import { FrameFormat, readFrames } from '@lib/framing';
import { startCore } from '@main/composition-root';
import { decodeCoreReply, type CoreReply } from '@main/shell-protocol';

import { SIDECAR_HOOKS } from '../../../support/sidecar-process.ts';

const CAP_MS = 20_000;
const format = new FrameFormat(FRAME_MAGIC, MAX_FRAME_PAYLOAD_BYTES);

/** Un mensaje del shell a core. */
export interface ShellMessage {
  readonly type: 'Request' | 'Shutdown';
  readonly payload: unknown;
}

/** Cómo lanzar core en la prueba. */
export interface InProcessOptions {
  /** Lo que el shell ya mandó antes de que core empiece a arrancar. */
  readonly early?: readonly ShellMessage[];
  /** Cierra stdin antes de arrancar, detrás de `early`. */
  readonly endInputEarly?: boolean;
  /** Ejecutable de Node para `engine`; uno que no existe hace que `engine` no arranque. */
  readonly execPath?: string;
  readonly signal?: AbortSignal;
}

/** core corriendo en la prueba. */
export interface InProcessCore {
  readonly exit: Promise<number>;
  send(message: ShellMessage): void;
  closeInput(): void;
  /** Espera el final y devuelve el código, los mensajes al shell (validados) y stderr. */
  finish(): Promise<{ code: number; replies: CoreReply[]; stderr: string }>;
}

/** Trama del shell lista para escribir en stdin. */
function frame(message: ShellMessage): Buffer {
  const envelope = { protocolVersion: 1, messageId: crypto.randomUUID(), ...message };
  const payload = new TextEncoder().encode(JSON.stringify(envelope));
  const header = format.header(payload.length);
  if (!header.ok) throw new Error('mensaje de prueba demasiado grande');
  return Buffer.concat([header.value, payload]);
}

/** Arranca core con `argv` sobre tuberías en memoria. */
export function startInProcess(argv: readonly string[], options: InProcessOptions = {}): InProcessCore {
  const stdin = new PassThrough();
  const stdout = new PassThrough();
  const stderr = new PassThrough();
  const errText: Buffer[] = [];
  stderr.on('data', (chunk: Buffer) => errText.push(chunk));
  const raw: unknown[] = [];
  const reading = readFrames(stdout, format, {
    signal: AbortSignal.timeout(CAP_MS),
    onFrame: (payload) => {
      raw.push(JSON.parse(new TextDecoder().decode(payload)));
      return { ok: true, value: undefined };
    },
  });
  for (const message of options.early ?? []) stdin.write(frame(message));
  if (options.endInputEarly === true) stdin.end();
  const exit = startCore(
    {
      argv,
      env: { TMPDIR: '/tmp' },
      execPath: options.execPath ?? process.execPath,
      execArgv: ['--import', SIDECAR_HOOKS],
      pid: process.pid,
      stdin,
      stdout,
      stderr,
      host: { platform: 'linux', release: '6', arch: 'x64', tempDir: '/tmp' },
    },
    options.signal ?? AbortSignal.timeout(CAP_MS),
  );
  return {
    exit,
    send: (message) => {
      stdin.write(frame(message));
    },
    closeInput: () => {
      stdin.end();
    },
    finish: async () => {
      const code = await exit;
      stdout.end();
      await reading;
      const replies = raw.map((message) => {
        const decoded = decodeCoreReply(message);
        if (!decoded.ok) throw new Error(`core mandó un mensaje inválido: ${JSON.stringify(message)}`);
        return decoded.value;
      });
      return { code, replies, stderr: Buffer.concat(errText).toString('utf8') };
    },
  };
}
