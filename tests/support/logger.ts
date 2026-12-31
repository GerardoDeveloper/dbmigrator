// Logger de prueba (001 T059): implementa el puerto Logger guardando cada aviso en memoria, para comprobar qué se avisa
// y que nunca lleve el mensaje de un error. No entra en el producto.
import type { LogFields, Logger } from '@application/ports/Logger';

/** Un aviso recibido: su nivel, su mensaje fijo y sus campos. */
export interface LoggedEntry {
  readonly level: 'debug' | 'info' | 'warn' | 'error';
  readonly msg: string;
  readonly fields: LogFields | undefined;
}

/** Logger que guarda los avisos en orden. */
export class RecordingLogger implements Logger {
  readonly entries: LoggedEntry[] = [];

  debug(msg: string, fields?: LogFields): void {
    this.entries.push({ level: 'debug', msg, fields });
  }

  info(msg: string, fields?: LogFields): void {
    this.entries.push({ level: 'info', msg, fields });
  }

  warn(msg: string, fields?: LogFields): void {
    this.entries.push({ level: 'warn', msg, fields });
  }

  error(msg: string, fields?: LogFields): void {
    this.entries.push({ level: 'error', msg, fields });
  }
}
