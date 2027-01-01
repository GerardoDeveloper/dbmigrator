// Puerto de logging (001 T011, logging.md §13, 001 FR-018). El adaptador con pino (`PinoLogger`), la redacción de
// lib/redaction, la rotación, el archivo por proceso y por Run y el canal del renderer están en
// `infrastructure/logging/` (001 T045 y T046). Los logs son técnicos: la fuente de verdad de una migración es el
// TraceStore.
import type { ChunkId, RunId } from '@domain/value-objects/Identifier';

/**
 * Campos estándar de §13 que aporta quien registra. `ts`, `level`, `process` y `msg` los pone el adaptador.
 *
 * Por qué es un conjunto cerrado: sin un objeto libre de contexto, ningún llamador puede volcar una configuración de
 * conexión o un error del driver con un secreto adentro; la redacción del adaptador (T046) es la segunda barrera.
 *
 * Contrato del adaptador (001 T045): los tipos se pueden eludir (un argumento de tipo explícito, una variable anotada
 * como `LogFields`, un `as`), así que el adaptador copia uno por uno solo los campos de esta interfaz y descarta
 * cualquier otra clave; nunca pasa el objeto `fields` entero a pino ni lo serializa tal cual.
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
 * Claves de `F` fuera de `LogFields`, rama por rama si `F` es una unión. Distribuye porque `keyof` de una unión da solo
 * las claves comunes: sin distribuir, una rama con `password` no dejaría ninguna clave de más.
 */
type ExtraLogKeys<F> = F extends unknown ? Exclude<keyof F, keyof LogFields> : never;

/**
 * Tipo de `this` de cada nivel: `unknown` (cualquier receptor) si `F` es exacto, `never` (ningún receptor) si no. Así
 * la llamada con una clave de más no compila («The 'this' context … is not assignable to … 'never'»), `F` se infiere
 * del argumento `fields` desnudo (que conserva la unión entera) y un doble o adaptador sin `this` declarado sigue
 * implementando el puerto. Un parámetro extra de tipo `never` también rechaza la llamada, pero obliga a cada
 * implementación a declararlo; un tipo intersectado o condicional en `fields` reduce la unión a su supertipo al
 * inferir y deja pasar la rama con el secreto.
 */
type ExactnessGuard<F extends LogFields> = [ExtraLogKeys<F>] extends [never] ? unknown : never;

/**
 * `F` si ninguna de sus ramas trae una clave fuera de `LogFields`; `never` si alguna la trae. Sirve para preguntar en
 * un tipo si un valor puede llegar al logger: un valor con una clave de más, aunque llegue en una variable o como
 * retorno de una función, no extiende `ExactLogFields` de su propio tipo.
 */
// Se deriva de ExactnessGuard para que la regla de exactitud viva en un solo lugar.
export type ExactLogFields<F extends LogFields> = [ExactnessGuard<F>] extends [never] ? never : F;

/**
 * Logger estructurado. Patrón: puerto de un Adapter (Art. XVIII), porque pino y los archivos de log son tecnología
 * externa. Un adaptador nunca escribe en `stdout`, que en `core` y `engine` es solo del protocolo (012 FR-005).
 *
 * `msg` es un texto fijo del código: los datos variables van en `fields`, nunca interpolados en el mensaje. La firma
 * genérica exacta es la primera barrera: rechaza un objeto con claves fuera de §13 en un literal, en una variable o en
 * una unión donde solo una rama trae la clave de más. Lo que los tipos no atajan: un argumento de tipo explícito
 * (`info<LogFields>(msg, conexion)`), una variable anotada como `LogFields` que recibió un objeto con claves de más por
 * otra vía, y un `as`. Eso lo cubre la copia campo por campo del adaptador (contrato de `LogFields`, 001 T045), que
 * sigue siendo obligatoria. Un doble o adaptador implementa cada nivel como `(msg: string, fields?: LogFields)`.
 */
export interface Logger {
  debug<F extends LogFields = LogFields>(this: ExactnessGuard<F>, msg: string, fields?: F): void;
  info<F extends LogFields = LogFields>(this: ExactnessGuard<F>, msg: string, fields?: F): void;
  warn<F extends LogFields = LogFields>(this: ExactnessGuard<F>, msg: string, fields?: F): void;
  error<F extends LogFields = LogFields>(this: ExactnessGuard<F>, msg: string, fields?: F): void;
}
