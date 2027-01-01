// Log del renderer (001 T046, §13): `renderer-YYYY-MM-DD.log`, escrito por `core` con lo que llega por `log:write`.
// Recibe el pedido ya validado por el contrato y escribe un mensaje fijo elegido por `event`, con los datos de la lista
// cerrada como campos. Patrón: Adapter, porque deja el escritor pino detrás de `write(entry)`.
import { isRedactedRecord, type Redactor } from '@lib/redaction';
import type { IpcRequest } from '@shared/contracts/ipc';

import type { PinoLogWriter } from './PinoLogWriter';

/** Pedido validado de `log:write`. */
export type RendererLogEntry = IpcRequest<'log:write'>;

// Mensaje fijo de cada evento: el texto nunca viene del renderer.
const MESSAGES: Readonly<Record<RendererLogEntry['event'], string>> = {
  'unhandled-error': 'renderer unhandled error',
};

/**
 * Escritor del log del renderer.
 *
 * Contrato: copia solo `errorKind`, `errorCode` y `count`; pasa por la redacción como cualquier registro. Nunca lanza.
 *
 * Complejidad: O(1) por aviso.
 */
export class RendererLog {
  readonly #writer: PinoLogWriter;
  readonly #redact: Redactor;

  /**
   * Guarda el escritor del archivo del renderer y la redacción.
   *
   * @param writer - Escritor con `process: 'renderer'`.
   * @param redact - Redacción de secretos.
   */
  constructor(writer: PinoLogWriter, redact: Redactor) {
    this.#writer = writer;
    this.#redact = redact;
  }

  /**
   * Escribe un aviso del renderer con nivel `error`.
   *
   * @param entry - Pedido validado.
   */
  write(entry: RendererLogEntry): void {
    const fields = this.#redact({ errorKind: entry.errorKind, errorCode: entry.errorCode, count: entry.count });
    if (!isRedactedRecord(fields)) return;
    this.#writer.write({ level: 'error', msg: MESSAGES[entry.event], fields, also: undefined });
  }
}
