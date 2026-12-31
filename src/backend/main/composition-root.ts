// Composition root de `core` (001 T015 (a), 012 T002): DI manual de lo que usa el punto de entrada (reloj, ids de
// mensaje, logger a stderr, router IPC con `app:getInfo`, canal enmarcado con el shell y lanzamiento de `engine`). Sin
// registro de plugins: lo suma 001 T015 (b) con 004 T002. `engine` corre con el mismo Node y las mismas opciones de
// Node que `core` (`execArgv`), por tuberías estándar y con el entorno de la lista blanca, nunca el de `core` (FR-006).
import { randomFillSync } from 'node:crypto';
import type { Readable, Writable } from 'node:stream';

import type { Logger } from '@application/ports/Logger';
import {
  decodeEngineEvent,
  FRAME_MAGIC,
  MAX_FRAME_PAYLOAD_BYTES,
  type EngineCommand,
  type EngineEvent,
} from '@engine-host/protocol';
import { StderrLogger } from '@infrastructure/logging/StderrLogger';
import { launchChild, minimalEnv } from '@infrastructure/system/ChildProcessLauncher';
import { FramedJsonChannel } from '@infrastructure/system/FramedJsonChannel';
import { SystemClock } from '@infrastructure/system/SystemClock';
import { FrameFormat } from '@lib/framing';
import { createUuidV7Generator } from '@lib/uuid';
import type { Result } from '@shared/result';

import { parseCoreArgs, type CoreArgs } from './core-args';
import { CORE_EXIT_CODES, runCore, type CoreParts, type EngineLink } from './core';
import { buildAppInfo, createAppInfoHandler, type HostSystem } from './ipc/controllers/app-info';
import { createIpcRouter } from './ipc/router';
import { decodeShellCommand, type CoreReply, type ShellCommand } from './shell-protocol';

// Lista blanca del entorno de `engine` (FR-006): solo lo que Node necesita para arrancar y ubicar la carpeta temporal en
// Linux y Windows. Ni NODE_OPTIONS ni nada del shell. 012 T006 suma la prueba de canarios.
export const ENGINE_ENV_ALLOWLIST: readonly string[] = ['SYSTEMROOT', 'TEMP', 'TMP', 'TMPDIR'];

/** Código de salida si `core` no puede arrancar (argumentos inválidos o SO no soportado). */
export const CORE_STARTUP_FAILED = 2;

/** Lo que `core` toma de su proceso. `stdout` es el stdout real del protocolo, ya tomado por la guarda. */
export interface CoreProcess {
  readonly argv: readonly string[];
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly execPath: string;
  readonly execArgv: readonly string[];
  readonly stdin: Readable;
  readonly stdout: Writable;
  readonly stderr: Writable;
  readonly host: HostSystem;
}

export async function startCore(proc: CoreProcess, signal: AbortSignal): Promise<number> {
  const clock = new SystemClock();
  const logger = new StderrLogger({
    process: 'core',
    clock,
    write: (line) => {
      proc.stderr.write(line);
    },
  });
  const parts = createCoreParts(proc, logger, () => clock.now());
  if (!parts.ok) {
    logger.error('core startup rejected');
    return CORE_STARTUP_FAILED;
  }
  return CORE_EXIT_CODES[await runCore(parts.value, signal)];
}

function createCoreParts(
  proc: CoreProcess,
  logger: Logger,
  now: () => number,
): Result<CoreParts, { readonly code: string }> {
  const args = parseCoreArgs(proc.argv);
  if (!args.ok) return args;
  const info = buildAppInfo(args.value, proc.host);
  if (!info.ok) return info;
  const format = new FrameFormat(FRAME_MAGIC, MAX_FRAME_PAYLOAD_BYTES);
  // EPIPE si el shell cierra la tubería: sin listener tiraría el proceso; el cierre lo informa el fin de stdin.
  proc.stdout.on('error', () => undefined);
  const shell = new FramedJsonChannel<ShellCommand, CoreReply>({
    input: proc.stdin,
    output: proc.stdout,
    format,
    decode: decodeShellCommand,
  });
  const router = createIpcRouter({ 'app:getInfo': createAppInfoHandler(info.value) }, logger);
  const nextMessageId = createUuidV7Generator({
    now,
    fillRandom: (target) => {
      randomFillSync(target);
    },
  });
  const startEngine = (): EngineLink => launchEngine(proc, args.value, format);
  return { ok: true, value: { shell, startEngine, router, nextMessageId, logger } };
}

function launchEngine(proc: CoreProcess, args: CoreArgs, format: FrameFormat): EngineLink {
  const child = launchChild(
    {
      command: proc.execPath,
      args: [...proc.execArgv, args.engineEntry],
      env: minimalEnv(proc.env, ENGINE_ENV_ALLOWLIST),
    },
    proc.stderr,
  );
  const channel = new FramedJsonChannel<EngineEvent, EngineCommand>({
    input: child.output,
    output: child.input,
    format,
    decode: decodeEngineEvent,
  });
  return {
    channel,
    exited: child.exited,
    closeInput: () => {
      child.input.end();
    },
  };
}
