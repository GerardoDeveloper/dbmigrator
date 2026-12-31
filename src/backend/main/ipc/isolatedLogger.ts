// Logger aislado del borde IPC (001 T031): un registro que falla (disco lleno, adaptador roto, un getter hostil) no
// cambia la respuesta al renderer ni hace rechazar al router. Patrón: Decorator, porque agrega el aislamiento sin
// tocar el adaptador y sin que el borde tenga un `try` por cada aviso.
import type { LogFields, Logger } from '@application/ports/Logger';

export function isolateLogger(logger: Logger): Logger {
  return {
    debug: (msg: string, fields?: LogFields) => {
      attempt(() => {
        logger.debug(msg, fields);
      });
    },
    info: (msg: string, fields?: LogFields) => {
      attempt(() => {
        logger.info(msg, fields);
      });
    },
    warn: (msg: string, fields?: LogFields) => {
      attempt(() => {
        logger.warn(msg, fields);
      });
    },
    error: (msg: string, fields?: LogFields) => {
      attempt(() => {
        logger.error(msg, fields);
      });
    },
  };
}

function attempt(write: () => void): void {
  try {
    write();
  } catch {
    // El aviso es accesorio a la respuesta: se descarta junto con su error, que puede citar lo que recibió.
  }
}
