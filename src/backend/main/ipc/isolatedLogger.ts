// Logger aislado del borde IPC (001 T031): un registro que falla (disco lleno, adaptador roto, un getter hostil) no
// cambia la respuesta al renderer ni hace rechazar al router. Patrón: Decorator, porque agrega el aislamiento sin
// tocar el adaptador y sin que el borde tenga un `try` por cada aviso.
import type { LogFields, Logger } from '@application/ports/Logger';

/**
 * Devuelve un logger que nunca lanza: cada aviso se escribe en `logger` dentro de un `try`.
 *
 * Patrón: Decorator, porque agrega el aislamiento sin tocar el adaptador de logs y sin que el borde tenga un `try` por
 * cada aviso.
 *
 * Porqué: un registro que falla no debe cambiar la respuesta al renderer ni hacer rechazar al router. El error del
 * registro se descarta a propósito: puede citar lo que se estaba registrando, y eso puede ser un secreto.
 *
 * Efectos: E/S solo a través de `logger`. No reintenta y no guarda los avisos que fallan.
 *
 * @param logger - Logger real, del adaptador.
 * @returns Logger con las mismas cuatro operaciones, que no dejan salir errores.
 */
export function isolateLogger(logger: Logger): Logger {
  return {
    /**
     * Escribe un aviso `debug`. Si el registro falla, se descarta sin dejar salir el error.
     *
     * @param msg - Texto del aviso.
     * @param fields - Campos opcionales del aviso.
     */
    debug: (msg: string, fields?: LogFields) => {
      attempt(() => {
        logger.debug(msg, fields);
      });
    },
    /**
     * Escribe un aviso `info`. Si el registro falla, se descarta sin dejar salir el error.
     *
     * @param msg - Texto del aviso.
     * @param fields - Campos opcionales del aviso.
     */
    info: (msg: string, fields?: LogFields) => {
      attempt(() => {
        logger.info(msg, fields);
      });
    },
    /**
     * Escribe un aviso `warn`. Si el registro falla, se descarta sin dejar salir el error.
     *
     * @param msg - Texto del aviso.
     * @param fields - Campos opcionales del aviso.
     */
    warn: (msg: string, fields?: LogFields) => {
      attempt(() => {
        logger.warn(msg, fields);
      });
    },
    /**
     * Escribe un aviso `error`. Si el registro falla, se descarta sin dejar salir el error.
     *
     * @param msg - Texto del aviso.
     * @param fields - Campos opcionales del aviso.
     */
    error: (msg: string, fields?: LogFields) => {
      attempt(() => {
        logger.error(msg, fields);
      });
    },
  };
}

/**
 * Ejecuta `write` y descarta cualquier error que lance.
 *
 * Porqué: el aviso es accesorio a la respuesta. Su error puede citar lo que recibió, así que tampoco se registra.
 *
 * @param write - Escritura del aviso, sin parámetros.
 */
function attempt(write: () => void): void {
  try {
    write();
  } catch {
    // El aviso es accesorio a la respuesta: se descarta junto con su error, que puede citar lo que recibió.
  }
}
