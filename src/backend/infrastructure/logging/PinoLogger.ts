// Adaptador del puerto `Logger` con pino (001 T045 y T046, §13). Copia uno por uno solo los campos de `LogFields`, con
// el tipo que declara el puerto, y nunca pasa ni serializa el objeto recibido (contrato de `LogFields`). Después la
// redacción de `lib/redaction` es la segunda barrera. Un registro con un `runId` válido va también al archivo del Run.
import type { LogFields, Logger } from '@application/ports/Logger';
import { parseIdentifier } from '@domain/value-objects/Identifier';
import { isRedactedRecord, type Redactor } from '@lib/redaction';

import type { LineSink, LogLevel, PinoLogWriter } from './PinoLogWriter';

/** Archivo de cada Run, para los registros que traen `runId`. */
export interface RunLineSinks {
  /** Destino del Run; el `runId` ya es un identificador válido. */
  run(runId: string): LineSink;
}

/** Partes del adaptador. */
export interface PinoLoggerParts {
  readonly writer: PinoLogWriter;
  readonly redact: Redactor;
  readonly runs: RunLineSinks;
}

// Tope de un campo de texto: un nombre de tabla o de fase no llega a esto, y una línea queda acotada.
const MAX_TEXT_FIELD = 512;

type CopiedValue = string | number;

/**
 * Copia de cada campo de `LogFields`: devuelve el valor si tiene el tipo del puerto, o `undefined` si no.
 *
 * Porqué: el tipo mapeado obliga a sumar acá todo campo nuevo del puerto; un campo sin copia no compila.
 */
const COPIERS: { readonly [K in keyof Required<LogFields>]: (value: unknown) => CopiedValue | undefined } = {
  runId: text,
  phase: text,
  table: text,
  chunkId: text,
  correlationId: text,
  /**
   * Copia la duración en milisegundos si es un número finito.
   *
   * Porqué: `NaN` e `Infinity` no son JSON válido; se descartan en vez de escribir una línea que no se puede leer.
   *
   * @param value - Valor recibido; puede ser de cualquier tipo.
   * @returns El número, o `undefined` si no es finito.
   */
  durationMs: (value) => (typeof value === 'number' && Number.isFinite(value) ? value : undefined),
  /**
   * Copia la cantidad de filas como texto decimal.
   *
   * Porqué: `bigint` como texto decimal. Un número JSON mayor que 2^53 perdería dígitos al leerlo (Art. III).
   *
   * @param value - Valor recibido; puede ser de cualquier tipo.
   * @returns El texto decimal, o `undefined` si no es `bigint`.
   */
  rows: (value) => (typeof value === 'bigint' ? value.toString() : undefined),
};

const FIELD_COPIERS: readonly (readonly [string, (value: unknown) => CopiedValue | undefined])[] =
  Object.entries(COPIERS);

/**
 * Logger de los sidecars sobre pino.
 *
 * Patrón: Adapter del puerto `Logger`, porque pino y los archivos de log son tecnología externa.
 *
 * Contrato: nunca lanza y nunca escribe en stdout. Un campo con un tipo distinto del que declara el puerto se descarta,
 * igual que una clave fuera de `LogFields`; un texto se corta a 512 caracteres.
 *
 * Complejidad: O(m) tiempo y memoria por registro; m = tamaño de los campos copiados.
 */
export class PinoLogger implements Logger {
  readonly #parts: PinoLoggerParts;

  /**
   * Guarda el escritor, la redacción y los archivos de Run.
   *
   * @param parts - Escritor, redacción y archivos de Run.
   */
  constructor(parts: PinoLoggerParts) {
    this.#parts = parts;
  }

  /**
   * Registra un aviso `debug`.
   *
   * @param msg - Texto fijo del código.
   * @param fields - Campos de §13.
   */
  debug(msg: string, fields?: LogFields): void {
    this.#log('debug', msg, fields);
  }

  /**
   * Registra un aviso `info`.
   *
   * @param msg - Texto fijo del código.
   * @param fields - Campos de §13.
   */
  info(msg: string, fields?: LogFields): void {
    this.#log('info', msg, fields);
  }

  /**
   * Registra un aviso `warn`.
   *
   * @param msg - Texto fijo del código.
   * @param fields - Campos de §13.
   */
  warn(msg: string, fields?: LogFields): void {
    this.#log('warn', msg, fields);
  }

  /**
   * Registra un aviso `error`.
   *
   * @param msg - Texto fijo del código.
   * @param fields - Campos de §13.
   */
  error(msg: string, fields?: LogFields): void {
    this.#log('error', msg, fields);
  }

  /**
   * Copia, redacta y escribe un registro.
   *
   * @param level - Nivel.
   * @param msg - Texto fijo.
   * @param fields - Lo recibido como campos; puede traer cualquier cosa.
   */
  #log(level: LogLevel, msg: unknown, fields: unknown): void {
    const copied = copyLogFields(fields);
    const redacted = this.#parts.redact(copied);
    // La copia es un objeto plano: la redacción devuelve otro objeto plano.
    if (!isRedactedRecord(redacted)) return;
    const runId = copied['runId'];
    const also =
      typeof runId === 'string' && parseIdentifier('RunId', runId).ok ? this.#parts.runs.run(runId) : undefined;
    // Un mensaje que no es texto (el tipo se puede eludir) no se convierte: podría ser un objeto con un secreto.
    this.#parts.writer.write({ level, msg: typeof msg === 'string' ? msg : '', fields: redacted, also });
  }
}

/**
 * Copia solo los campos de `LogFields` que tienen el tipo del puerto. Nunca lanza.
 *
 * Complejidad: O(k) tiempo y memoria; k = campos del puerto (fijo).
 *
 * @param fields - Lo recibido; puede no ser un objeto, ser un Proxy o tener getters que lanzan.
 * @returns Objeto nuevo con los campos válidos.
 */
export function copyLogFields(fields: unknown): { readonly [name: string]: CopiedValue } {
  const out: Record<string, CopiedValue> = {};
  if (typeof fields !== 'object' || fields === null) return out;
  for (const [name, copyField] of FIELD_COPIERS) {
    const value = copyField(readField(fields, name));
    if (value !== undefined) out[name] = value;
  }
  return out;
}

/**
 * Lee un campo sin dejar salir el error de un getter o de un Proxy.
 *
 * @param fields - Objeto recibido.
 * @param name - Campo.
 * @returns El valor, o `undefined` si leerlo lanza.
 */
function readField(fields: object, name: string): unknown {
  try {
    return Reflect.get(fields, name);
  } catch {
    return undefined;
  }
}

/**
 * Copia de un campo de texto, cortado a `MAX_TEXT_FIELD` caracteres.
 *
 * @param value - Valor recibido.
 * @returns El texto, o `undefined` si no es texto.
 */
function text(value: unknown): string | undefined {
  return typeof value === 'string' ? value.slice(0, MAX_TEXT_FIELD) : undefined;
}
