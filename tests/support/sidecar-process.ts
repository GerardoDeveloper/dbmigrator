// Sidecar real para las pruebas de proceso (012 T002 y T003): lanza un punto de entrada de `src/` con Node 24 y los
// ganchos de alias, habla el protocolo enmarcado por stdin/stdout y junta stderr. Todo con tope: cada espera corta con
// la señal del tope, y `kill` mata el grupo de procesos entero (también `engine` cuando el lanzado es `core`), así no
// quedan huérfanos aunque la prueba falle. Sin dormir: se espera por eventos. No entra en el producto.
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { FRAME_MAGIC, MAX_FRAME_PAYLOAD_BYTES } from '@engine-host/protocol';
import { ABORTED, raceAbort } from '@lib/abort';
import { FrameFormat, FrameWriter, readFrames } from '@lib/framing';

export const SIDECAR_HOOKS = fileURLToPath(new URL('./sidecar-hooks.ts', import.meta.url));
export const STDOUT_NOISE_PRELOAD = fileURLToPath(new URL('./stdout-noise.ts', import.meta.url));
export const EXIT_CLOCK_PRELOAD = fileURLToPath(new URL('./exit-clock.ts', import.meta.url));
export const CORE_ENTRY = fileURLToPath(new URL('../../src/backend/main/index.ts', import.meta.url));
export const ENGINE_ENTRY = fileURLToPath(new URL('../../src/backend/engine-host/main.ts', import.meta.url));
// Tope de cada espera: por debajo del testTimeout de Vitest, para que el error diga qué se esperaba.
const CAP_MS = 20_000;

const format = new FrameFormat(FRAME_MAGIC, MAX_FRAME_PAYLOAD_BYTES);

export interface SidecarExit {
  readonly code: number | null;
  readonly signal: NodeJS.Signals | null;
}

/** Precargas y entorno opcionales del sidecar. */
export interface SidecarExtra {
  readonly preloads?: readonly string[];
  readonly env?: Readonly<Record<string, string>>;
  // `false` para un punto de entrada ya empaquetado (001 T021): corre sin los ganchos de alias, como en producción.
  readonly hooks?: boolean;
}

function isPreloadList(extra: readonly string[] | SidecarExtra): extra is readonly string[] {
  return Array.isArray(extra);
}

export class Sidecar {
  readonly #child: ChildProcessWithoutNullStreams;
  readonly #writer: FrameWriter;
  readonly #messages: unknown[] = [];
  #read = 0;
  #wake: (() => void) | undefined;
  // Mientras exista, la lectura de stdout espera en la próxima trama: el sidecar ve un shell que no lee.
  #held: Promise<void> | undefined;
  #stderr = '';
  readonly exited: Promise<SidecarExit>;
  // El fin del proceso aunque sus tuberías sigan abiertas (`exit`); `exited` espera además a que se cierren (`close`).
  readonly #ended: Promise<SidecarExit>;
  readonly framing: Promise<string>;

  // `extra`: las precargas, o un objeto con precargas y el entorno del sidecar (vacío si no se pasa).
  constructor(entry: string, args: readonly string[], extra: readonly string[] | SidecarExtra = []) {
    const options: SidecarExtra = isPreloadList(extra) ? { preloads: extra } : extra;
    const env = options.env ?? {};
    const hooks = options.hooks === false ? [] : [SIDECAR_HOOKS];
    const imports = [...hooks, ...(options.preloads ?? [])].flatMap((file) => ['--import', file]);
    this.#child = spawn(process.execPath, [...imports, entry, ...args], {
      detached: true,
      env: { ...env },
      stdio: 'pipe',
    });
    this.#child.stdin.on('error', () => undefined);
    this.#child.stderr.on('data', (chunk: Buffer) => {
      this.#stderr += chunk.toString('utf8');
    });
    this.#writer = new FrameWriter(this.#child.stdin, format);
    this.exited = new Promise((resolve) => {
      this.#child.once('close', (code, signal) => {
        resolve({ code, signal });
      });
    });
    this.#ended = new Promise((resolve) => {
      this.#child.once('exit', (code, signal) => {
        resolve({ code, signal });
      });
    });
    this.framing = this.#collect();
  }

  get stderr(): string {
    return this.#stderr;
  }

  get pid(): number {
    if (this.#child.pid === undefined) throw new Error('el sidecar no arrancó');
    return this.#child.pid;
  }

  async send(message: unknown): Promise<void> {
    const written = await this.#writer.write(
      new TextEncoder().encode(JSON.stringify(message)),
      AbortSignal.timeout(CAP_MS),
    );
    if (!written.ok) throw new Error(`no se pudo escribir al sidecar: ${written.error.code}`);
  }

  sendRaw(bytes: Uint8Array): void {
    this.#child.stdin.write(bytes);
  }

  // Cierra el extremo de lectura de stderr: las escrituras siguientes del sidecar a stderr dan EPIPE (test-breaker).
  closeStderr(): void {
    this.#child.stderr.destroy();
  }

  closeInput(): void {
    this.#child.stdin.end();
  }

  // Deja de leer stdout desde la próxima trama, así la tubería se llena (un shell que no lee). Devuelve cómo soltarla.
  holdOutput(): () => void {
    let release = (): void => undefined;
    this.#held = new Promise<void>((resolve) => {
      release = resolve;
    });
    return () => {
      this.#held = undefined;
      release();
    };
  }

  // Espera a que stderr contenga `text` y devuelve el resto de esa línea, con tope. Por evento: cada trozo de stderr.
  async waitStderrLine(text: string): Promise<string> {
    const found = (): string | undefined =>
      this.#stderr
        .split('\n')
        .find((line) => line.startsWith(text) && this.#stderr.includes(`${line}\n`))
        ?.slice(text.length);
    const done = new Promise<string>((resolve) => {
      const check = (): void => {
        const rest = found();
        if (rest === undefined) return;
        this.#child.stderr.off('data', check);
        resolve(rest);
      };
      this.#child.stderr.on('data', check);
      check();
    });
    const outcome = await raceAbort(done, AbortSignal.timeout(CAP_MS));
    if (outcome === ABORTED)
      throw new Error(`el sidecar no escribió «${text}» en ${String(CAP_MS)} ms\n${this.#stderr}`);
    return outcome;
  }

  async nextMessage(): Promise<unknown> {
    const outcome = await raceAbort(this.#nextMessage(), AbortSignal.timeout(CAP_MS));
    if (outcome === ABORTED) throw new Error(`el sidecar no envió un mensaje en ${String(CAP_MS)} ms\n${this.#stderr}`);
    return outcome;
  }

  async waitExit(): Promise<SidecarExit> {
    const outcome = await raceAbort(this.exited, AbortSignal.timeout(CAP_MS));
    if (outcome === ABORTED) throw new Error(`el sidecar no terminó en ${String(CAP_MS)} ms\n${this.#stderr}`);
    return outcome;
  }

  // Como `waitExit`, pero sin esperar a que se vacíe stdout: sirve con `holdOutput`, cuando nadie lee la tubería.
  async waitProcessExit(): Promise<SidecarExit> {
    const outcome = await raceAbort(this.#ended, AbortSignal.timeout(CAP_MS));
    if (outcome === ABORTED) throw new Error(`el sidecar no terminó en ${String(CAP_MS)} ms\n${this.#stderr}`);
    return outcome;
  }

  // Mata el grupo entero (el sidecar y sus hijos). ESRCH: ya no queda nadie, no es un error.
  kill(): void {
    try {
      process.kill(-this.pid, 'SIGKILL');
    } catch (error) {
      if (!(error instanceof Error && 'code' in error && error.code === 'ESRCH')) throw error;
    }
  }

  async #nextMessage(): Promise<unknown> {
    while (this.#read >= this.#messages.length) {
      await new Promise<void>((resolve) => {
        this.#wake = resolve;
      });
    }
    const message = this.#messages[this.#read];
    this.#read += 1;
    return message;
  }

  // Lee todas las tramas de stdout; termina con «ok» o con el código de la primera trama inválida.
  async #collect(): Promise<string> {
    const decoder = new TextDecoder('utf-8', { fatal: true });
    const result = await readFrames<never>(this.#child.stdout, format, {
      signal: AbortSignal.timeout(CAP_MS * 2),
      onFrame: async (payload) => {
        if (this.#held !== undefined) await this.#held;
        this.#messages.push(JSON.parse(decoder.decode(payload)));
        this.#wake?.();
        return { ok: true, value: undefined };
      },
    });
    return result.ok ? 'ok' : result.error.code;
  }
}

// Carpetas de datos de `coreArgs`: se borran al terminar el proceso de la prueba.
const dataDirs: string[] = [];
process.once('exit', () => {
  for (const dir of dataDirs) rmSync(dir, { recursive: true, force: true });
});

// Carpeta de datos nueva y vacía: `core` toma su bloqueo, así que dos pruebas en paralelo no pueden compartir una.
export function freshDataDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'dbm-core-data-'));
  dataDirs.push(dir);
  return dir;
}

// Mismos argumentos de arranque que pasaría el shell, con la ruta del engine de src/ y una carpeta de datos propia.
export function coreArgs(engineEntry = ENGINE_ENTRY, dataDir = freshDataDir()): string[] {
  return [
    `--engine-entry=${engineEntry}`,
    '--app-version=0.0.0-test',
    `--user-data-dir=${dataDir}`,
    `--logs-dir=${join(dataDir, 'logs')}`,
    '--secrets-backend=os_keystore',
  ];
}

// Argumentos de `engine` como los pasa `core`: el PID de su padre, que acá es el proceso de la prueba que lo lanza.
export function engineArgs(parentPid: number = process.pid): string[] {
  return [`--parent-pid=${String(parentPid)}`];
}
