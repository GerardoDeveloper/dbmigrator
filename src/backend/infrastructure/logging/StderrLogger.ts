// Logger mínimo a stderr de los sidecars (012 FR-005 (a) y (c)): una línea JSON por aviso con los campos que el puerto
// asigna al adaptador (§13: `ts`, `level`, `process`, `msg`). Los `fields` no se escriben: copiarlos campo por campo,
// con la redacción, la rotación y los archivos por proceso, es del adaptador de 001 T045 y T046, que reemplaza a este.
// Nunca escribe en stdout: recibe la función de escritura de stderr por inyección.
import type { Clock } from '@application/ports/Clock';
import type { Logger } from '@application/ports/Logger';

/** Nombre del proceso que firma cada línea: `core` o `engine`. */
export type SidecarProcess = 'core' | 'engine';

type Level = 'debug' | 'info' | 'warn' | 'error';

/** Dependencias del logger: quién firma, el reloj y la escritura de una línea en stderr. */
export interface StderrLoggerParts {
  readonly process: SidecarProcess;
  readonly clock: Clock;
  readonly write: (line: string) => void;
}

export class StderrLogger implements Logger {
  readonly #parts: StderrLoggerParts;

  constructor(parts: StderrLoggerParts) {
    this.#parts = parts;
  }

  debug(msg: string): void {
    this.#line('debug', msg);
  }

  info(msg: string): void {
    this.#line('info', msg);
  }

  warn(msg: string): void {
    this.#line('warn', msg);
  }

  error(msg: string): void {
    this.#line('error', msg);
  }

  #line(level: Level, msg: string): void {
    // La hora es del log, no un dato migrado: Date solo da el formato ISO en UTC.
    const ts = new Date(this.#parts.clock.now()).toISOString();
    this.#parts.write(`${JSON.stringify({ ts, level, process: this.#parts.process, msg })}\n`);
  }
}
