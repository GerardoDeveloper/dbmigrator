// Escritor JSON de los logs con pino (001 FR-018, §13): una línea por registro con `ts` (UTC, reloj inyectado),
// `level`, `process`, `msg` y los campos ya copiados y redactados, sin controles crudos. La línea va al archivo del proceso y, si el registro
// es de un Run, también al archivo de ese Run. Patrón: Adapter, porque pino queda detrás de `write(record)`.
import { pino, type Logger as Pino } from 'pino';

import type { Clock } from '@application/ports/Clock';
import type { RedactedRecord } from '@lib/redaction';

/** Nivel de un registro, de menor a mayor. */
export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

/** Destino de líneas completas. `write` no debe lanzar. */
export interface LineSink {
  write(line: string): void;
}

/** Registro listo para escribir: los campos ya vienen copiados y redactados. */
export interface LogRecord {
  readonly level: LogLevel;
  /** Texto fijo del código. */
  readonly msg: string;
  readonly fields: RedactedRecord;
  /** Destino extra de la línea (el archivo del Run), o `undefined`. */
  readonly also: LineSink | undefined;
}

/** Partes del escritor. */
export interface PinoLogWriterParts {
  /** Proceso que firma cada línea (`core`, `engine`, `renderer`). */
  readonly process: string;
  readonly clock: Clock;
  /** Nivel mínimo que se escribe. */
  readonly level: LogLevel;
  /** Archivo del proceso. */
  readonly main: LineSink;
}

/**
 * Escritor de registros con pino.
 *
 * Contrato: pino serializa y llama a su destino en forma síncrona dentro de cada llamada, así que el destino extra se
 * fija antes de llamar y se limpia después; el reparto no necesita volver a leer la línea. pino no agrega `pid` ni
 * `hostname` (`base` solo con `process`): el nombre del equipo es un dato de la persona.
 *
 * Complejidad: `write` O(m) tiempo y memoria; m = tamaño de la línea.
 */
export class PinoLogWriter {
  readonly #pino: Pino;
  #also: LineSink | undefined;

  /**
   * Arma la instancia de pino con el destino de reparto.
   *
   * @param parts - Proceso, reloj, nivel mínimo y archivo del proceso.
   */
  constructor(parts: PinoLogWriterParts) {
    const fanout: LineSink = {
      /**
       * Escribe una línea en el archivo del proceso y, si hay, en el archivo del Run del registro en curso.
       *
       * Porqué: la línea se escapa una sola vez y le llega igual a los dos destinos, así el archivo del Run no difiere
       * del del proceso. Efectos: E/S a través de `main` y del destino extra. Complejidad: O(m) tiempo; m = largo de la
       * línea.
       *
       * @param line - Línea JSON completa, terminada en `\n`.
       */
      write: (line) => {
        const safe = escapeControls(line);
        parts.main.write(safe);
        this.#also?.write(safe);
      },
    };
    this.#pino = pino(
      {
        level: parts.level,
        base: { process: parts.process },
        messageKey: 'msg',
        /**
         * Arma la parte `ts` de la línea con la hora del reloj inyectado, en UTC.
         *
         * Porqué: pino usaría su propio reloj; el inyectado deja las pruebas fijar la hora. Un reloj inválido da `null`
         * y no tira el registro (ver `isoOrNull`).
         *
         * @returns El fragmento `,"ts":…` que pino pega en la línea.
         */
        timestamp: () => `,"ts":${JSON.stringify(isoOrNull(parts.clock.now()))}`,
        formatters: {
          /**
           * Escribe el nivel como texto (`info`, `warn`…) en lugar del número de pino.
           *
           * @param label - Nombre del nivel que pasa pino.
           * @returns El campo `level` de la línea.
           */
          level: (label) => ({ level: label }),
        },
      },
      fanout,
    );
  }

  /**
   * Escribe un registro. Nunca lanza: un registro que no se puede escribir se pierde.
   *
   * @param record - Nivel, mensaje fijo, campos redactados y destino extra.
   */
  write(record: LogRecord): void {
    // Vale solo porque pino llama a `fanout.write` en forma síncrona dentro de la llamada de abajo; con un destino
    // asíncrono la línea llegaría después del `finally` y se perdería el archivo del Run (o iría al de otro registro).
    this.#also = record.also;
    try {
      this.#pino[record.level](record.fields, record.msg);
    } catch {
      // Los campos son texto y números ya copiados: si aun así pino falla, se pierde el registro, no el proceso.
    } finally {
      this.#also = undefined;
    }
  }
}

// DEL, controles C1 y marcas bidi (Bidi_Control de Unicode): JSON los deja crudos y una terminal o un visor los
// interpretan. Los C0 ya los escapa la serialización JSON.
const RAW_CONTROLS = /[\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu;
// Ancho de los cuatro dígitos hexadecimales de `\uXXXX`.
const UNICODE_ESCAPE_DIGITS = 4;
const HEX = 16;

/**
 * Escapa como `\uXXXX` los controles que JSON deja crudos, para que la línea no los lleve.
 *
 * Porqué: la estructura de una línea JSON es ASCII, así que estos caracteres solo aparecen dentro de un texto, donde
 * `\uXXXX` es la misma cadena para quien la lee con `JSON.parse`.
 *
 * Complejidad: O(m) tiempo y memoria; m = largo de la línea.
 *
 * @param line - Línea JSON completa.
 * @returns La línea, sin esos caracteres crudos.
 */
function escapeControls(line: string): string {
  return line.replace(
    RAW_CONTROLS,
    (char) => `\\u${(char.codePointAt(0) ?? 0).toString(HEX).padStart(UNICODE_ESCAPE_DIGITS, '0')}`,
  );
}

/**
 * Hora en formato ISO 8601 UTC, o `null` si el reloj da un valor inválido.
 *
 * Porqué: la hora es del log, no un dato migrado; `Date` solo da el formato. Un reloj roto no tira el registro.
 *
 * @param ms - Milisegundos desde la época.
 * @returns Texto ISO o `null`.
 */
function isoOrNull(ms: number): string | null {
  const date = new Date(ms);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}
