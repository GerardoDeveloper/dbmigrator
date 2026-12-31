// Puerto de logging (001 T011, logging.md §13, 001 FR-018). El adaptador con pino, la redacción de lib/redaction, la
// rotación, el archivo por proceso y por Run y el canal del renderer son de 001 T045 y T046. Los logs son técnicos: la
// fuente de verdad de una migración es el TraceStore.
import type { ChunkId, RunId } from '@domain/value-objects/Identifier';

/**
 * Campos estándar de §13 que aporta quien registra. `ts`, `level`, `process` y `msg` los pone el adaptador.
 *
 * Por qué es un conjunto cerrado: sin un objeto libre de contexto, ningún llamador puede volcar una configuración de
 * conexión o un error del driver con un secreto adentro; la redacción del adaptador (T046) es la segunda barrera.
 *
 * Contrato del adaptador (001 T045): los tipos se pueden eludir (un objeto en una variable con una clave de más, un
 * `as`), así que el adaptador copia uno por uno solo los campos de esta interfaz y descarta cualquier otra clave;
 * nunca pasa el objeto `fields` entero a pino ni lo serializa tal cual.
 */
export interface LogFields {
  readonly runId?: RunId;
  readonly phase?: string;
  readonly table?: string;
  readonly chunkId?: ChunkId;
  readonly durationMs?: number;
  readonly rows?: bigint;
  /** El `requestId` del pedido IPC que originó el registro (§13, correlación). */
  readonly correlationId?: string;
}

/**
 * Logger estructurado. Patrón: puerto de un Adapter (Art. XVIII), porque pino y los archivos de log son tecnología
 * externa. Un adaptador nunca escribe en `stdout`, que en `core` y `engine` es solo del protocolo (012 FR-005).
 *
 * `msg` es un texto fijo del código: los datos variables van en `fields`, nunca interpolados en el mensaje.
 */
export interface Logger {
  debug(msg: string, fields?: LogFields): void;
  info(msg: string, fields?: LogFields): void;
  warn(msg: string, fields?: LogFields): void;
  error(msg: string, fields?: LogFields): void;
}
