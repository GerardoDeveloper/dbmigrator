// Logger que reparte cada aviso entre varios (001 T046): el archivo con pino y el espejo mínimo en stderr. Patrón:
// Composite, porque el composition root arma un solo `Logger` con los dos destinos y nadie más sabe que son dos.
import type { LogFields, Logger } from '@application/ports/Logger';

type Level = 'debug' | 'info' | 'warn' | 'error';

/**
 * Logger compuesto: pasa cada aviso a todos sus loggers, en orden, aislando a cada uno.
 *
 * Porqué: si el archivo de log falla (disco lleno), el espejo en stderr sigue siendo el diagnóstico que lee el shell
 * (012 FR-005 (c)); y si stderr falla, el archivo sigue. Un logger que lanza no corta a los siguientes.
 *
 * Complejidad: O(k) por aviso; k = loggers (fijo).
 */
export class TeeLogger implements Logger {
  readonly #loggers: readonly Logger[];

  /**
   * Guarda los loggers.
   *
   * @param loggers - Loggers que reciben cada aviso.
   */
  constructor(loggers: readonly Logger[]) {
    this.#loggers = loggers;
  }

  /**
   * Reparte un aviso `debug`.
   *
   * @param msg - Texto fijo.
   * @param fields - Campos de §13.
   */
  debug(msg: string, fields?: LogFields): void {
    this.#each('debug', msg, fields);
  }

  /**
   * Reparte un aviso `info`.
   *
   * @param msg - Texto fijo.
   * @param fields - Campos de §13.
   */
  info(msg: string, fields?: LogFields): void {
    this.#each('info', msg, fields);
  }

  /**
   * Reparte un aviso `warn`.
   *
   * @param msg - Texto fijo.
   * @param fields - Campos de §13.
   */
  warn(msg: string, fields?: LogFields): void {
    this.#each('warn', msg, fields);
  }

  /**
   * Reparte un aviso `error`.
   *
   * @param msg - Texto fijo.
   * @param fields - Campos de §13.
   */
  error(msg: string, fields?: LogFields): void {
    this.#each('error', msg, fields);
  }

  /**
   * Pasa el aviso a cada logger; el error de uno se descarta, porque puede citar lo que se registraba.
   *
   * @param level - Nivel.
   * @param msg - Texto fijo.
   * @param fields - Campos.
   */
  #each(level: Level, msg: string, fields: LogFields | undefined): void {
    for (const logger of this.#loggers) {
      try {
        logger[level](msg, fields);
      } catch {
        // Un destino roto no corta a los demás.
      }
    }
  }
}
