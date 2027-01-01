// Espejo mínimo a stderr de los sidecars (012 FR-005 (a) y (c)): una línea JSON por aviso con `ts`, `level`, `process`
// y `msg` (§13). No escribe los `fields`, a propósito. El archivo con los campos, copiados y redactados, lo escribe
// `PinoLogger` (001 T045 y T046), y `createProcessLogging` le pasa a este espejo solo los `warn` y los `error`, vía
// `TeeLogger`. Nunca escribe en stdout: recibe la función de escritura de stderr por inyección.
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

/**
 * Logger de los sidecars: escribe una línea JSON por aviso en stderr.
 *
 * Patrón: Adapter del puerto `Logger`, porque el stderr del proceso y su formato son tecnología externa.
 *
 * Porqué: stdout es solo del protocolo (012 FR-005), así que el log va a stderr. No recibe los `fields` a propósito: un
 * espejo que volcara el detalle de un Run llenaría la tubería que lee el shell, y sin la copia y la redacción de
 * `PinoLogger` un campo podría llevar un secreto a stderr. El segundo argumento de la interfaz se descarta en silencio;
 * el archivo con pino es el que los copia y redacta.
 *
 * Efectos: E/S sobre stderr, a través de `write`. Memoria O(1) por línea.
 */
export class StderrLogger implements Logger {
  readonly #parts: StderrLoggerParts;

  /**
   * Guarda quién firma las líneas, el reloj y la escritura de stderr.
   *
   * Efectos: ninguno; no escribe hasta que se registra un aviso.
   *
   * @param parts - Proceso que firma, reloj y función de escritura de una línea.
   */
  constructor(parts: StderrLoggerParts) {
    this.#parts = parts;
  }

  /**
   * Registra un aviso de nivel `debug`.
   *
   * @param msg - Texto fijo del código; los datos variables no van acá (ver `Logger`).
   */
  debug(msg: string): void {
    this.#line('debug', msg);
  }

  /**
   * Registra un aviso de nivel `info`.
   *
   * @param msg - Texto fijo del código; los datos variables no van acá (ver `Logger`).
   */
  info(msg: string): void {
    this.#line('info', msg);
  }

  /**
   * Registra un aviso de nivel `warn`.
   *
   * @param msg - Texto fijo del código; los datos variables no van acá (ver `Logger`).
   */
  warn(msg: string): void {
    this.#line('warn', msg);
  }

  /**
   * Registra un aviso de nivel `error`.
   *
   * @param msg - Texto fijo del código; los datos variables no van acá (ver `Logger`).
   */
  error(msg: string): void {
    this.#line('error', msg);
  }

  /**
   * Escribe una línea JSON con la hora UTC, el nivel, el proceso y el mensaje.
   *
   * Porqué: la hora es del log, no un dato migrado. `Date` solo se usa para el formato ISO en UTC (Art. III). Un reloj
   * inválido no debe tumbar el proceso por un aviso: la línea sale con `ts: null`.
   *
   * Errores: no lanza por un reloj inválido. Los errores del destino son de quien lo arma (ver `startCore`).
   *
   * Efectos: llama una vez a `write` (E/S). Complejidad: O(m) tiempo y memoria; m = largo de `msg`.
   *
   * @param level - Nivel del aviso.
   * @param msg - Texto fijo del aviso.
   */
  #line(level: Level, msg: string): void {
    // La hora es del log, no un dato migrado: Date solo da el formato ISO en UTC.
    const date = new Date(this.#parts.clock.now());
    // Un reloj inválido (NaN, fuera de rango) no tumba el proceso: la línea sale con `ts: null`.
    const ts = Number.isNaN(date.getTime()) ? null : date.toISOString();
    this.#parts.write(`${JSON.stringify({ ts, level, process: this.#parts.process, msg })}\n`);
  }
}
