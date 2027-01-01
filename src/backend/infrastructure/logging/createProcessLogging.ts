// Armado de los logs de un sidecar (001 T046, §13, FR-018): archivo del proceso y de cada Run con pino, redacción de
// `lib/redaction` y un espejo en stderr de los avisos `warn` y `error`. Lo llaman los composition roots de `core` y
// `engine`; `core` arma además el log del renderer.
import type { Clock } from '@application/ports/Clock';
import type { LogFields, Logger } from '@application/ports/Logger';
import { createRedactor, type Redactor } from '@lib/redaction';

import { LogFiles } from './LogFiles';
import type { LogFileSystem } from './LogFileSystem';
import { PinoLogger } from './PinoLogger';
import { PinoLogWriter, type LogLevel } from './PinoLogWriter';
import { RendererLog } from './RendererLog';
import type { LogFileLimits, LogFileTrouble } from './RotatingLogFile';
import { TeeLogger } from './TeeLogger';

const MEBIBYTE = 1024 * 1024;

/** Topes de cada archivo: rota a los 10 MB (§13) y deja esperar en memoria hasta 1 MiB. */
export const LOG_FILE_LIMITS: LogFileLimits = { maxFileBytes: 10 * MEBIBYTE, maxPendingBytes: MEBIBYTE };

/**
 * Términos sensibles de §10.7 (`password`, `secret`, `token`, `connectionString` y `*.password`, que cubre la búsqueda a
 * cualquier profundidad), más `passphrase`, que el contrato IPC usa para la frase de una clave SSH.
 */
export const SECRET_TERMS: readonly string[] = ['password', 'secret', 'token', 'connectionString', 'passphrase'];

/** Texto que reemplaza a un valor redactado. */
export const REDACTED = '[REDACTED]';

// Profundidad máxima que se copia de un registro: los campos de §13 son planos.
const MAX_REDACTION_DEPTH = 8;

/** Partes comunes de los logs de un sidecar. */
export interface LoggingParts {
  readonly fs: LogFileSystem;
  readonly clock: Clock;
  /** Carpeta de logs que eligió el shell. */
  readonly dir: string;
  readonly level: LogLevel;
  /** Logger mínimo a stderr: recibe los avisos `warn` y `error` y los problemas de los archivos. */
  readonly mirror: Logger;
}

/** Logs de un sidecar ya armados. */
export interface ProcessLogging {
  readonly logger: Logger;
  /** Cierra el archivo de un Run que terminó. Nunca rechaza. */
  closeRun(runId: string): Promise<void>;
  /** Escribe lo pendiente y cierra los archivos. Nunca rechaza. */
  close(): Promise<void>;
}

/** Log del renderer ya armado (solo en `core`). */
export interface RendererLogging {
  readonly log: RendererLog;
  close(): Promise<void>;
}

/**
 * Arma los logs de `core` o de `engine`.
 *
 * Porqué del espejo: stderr es lo que lee el shell (012 FR-005 (c)) y lo único que queda si la carpeta de logs no se
 * puede escribir; lleva solo `warn` y `error`, sin campos, para no llenar la tubería con el detalle de un Run.
 *
 * @param parts - Sistema de archivos, reloj, carpeta, nivel y espejo.
 * @param processName - Proceso que firma.
 * @returns Logger compuesto y cierre de los archivos.
 */
export function createProcessLogging(parts: LoggingParts, processName: 'core' | 'engine'): ProcessLogging {
  const redact = secretRedactor();
  const files = new LogFiles({ ...fileParts(parts), name: processName });
  const writer = new PinoLogWriter({ process: processName, clock: parts.clock, level: parts.level, main: files.main });
  const file = new PinoLogger({ writer, redact, runs: files });
  return {
    logger: new TeeLogger([file, warningsOnly(parts.mirror)]),
    /**
     * Suelta el archivo de un Run que terminó.
     *
     * @param runId - Identificador del Run, ya validado.
     * @returns Promesa que se cumple cuando el archivo quedó cerrado; nunca rechaza.
     */
    closeRun: (runId) => files.closeRun(runId),
    /**
     * Escribe lo pendiente y cierra todos los archivos de este proceso.
     *
     * @returns Promesa que se cumple al cerrar; nunca rechaza.
     */
    close: () => files.close(),
  };
}

/**
 * Arma el log del renderer, que escribe `core` con lo que llega por `log:write`.
 *
 * @param parts - Sistema de archivos, reloj, carpeta, nivel y espejo (para los problemas del archivo).
 * @returns Escritor y cierre del archivo.
 */
export function createRendererLogging(parts: LoggingParts): RendererLogging {
  const files = new LogFiles({ ...fileParts(parts), name: 'renderer' });
  const writer = new PinoLogWriter({ process: 'renderer', clock: parts.clock, level: parts.level, main: files.main });
  return {
    log: new RendererLog(writer, secretRedactor()),
    /**
     * Escribe lo pendiente y cierra el archivo del renderer.
     *
     * @returns Promesa que se cumple al cerrar; nunca rechaza.
     */
    close: () => files.close(),
  };
}

/**
 * Arma la redacción de secretos con los términos de §10.7.
 *
 * Porqué: la misma lista para los logs de `core`, de `engine` y del renderer; una lista distinta por proceso dejaría un
 * secreto pasar por el canal que no la tiene.
 *
 * @returns Redactor que reemplaza por `REDACTED` el valor de cada clave sensible, hasta `MAX_REDACTION_DEPTH` niveles.
 */
function secretRedactor(): Redactor {
  return createRedactor({ terms: SECRET_TERMS, censor: REDACTED, maxDepth: MAX_REDACTION_DEPTH });
}

/**
 * Partes de `LogFiles` comunes a todos los archivos.
 *
 * @param parts - Partes de los logs.
 * @returns Todo menos el prefijo del archivo.
 */
function fileParts(parts: LoggingParts) {
  return {
    fs: parts.fs,
    clock: parts.clock,
    dir: parts.dir,
    limits: LOG_FILE_LIMITS,
    /**
     * Avisa en el espejo de stderr que un archivo de log tuvo un problema.
     *
     * Porqué: el texto es fijo. El error del SO cita la ruta del archivo, y eso no debe llegar a stderr.
     *
     * @param trouble - Qué pasó: escritura fallida o líneas descartadas.
     */
    onTrouble: (trouble: LogFileTrouble) => {
      parts.mirror.warn(trouble === 'write-failed' ? 'log file write failed' : 'log lines dropped');
    },
  };
}

/**
 * Devuelve un logger que pasa a `logger` solo los avisos `warn` y `error`.
 *
 * @param logger - Logger de destino.
 * @returns Logger filtrado.
 */
function warningsOnly(logger: Logger): Logger {
  return {
    /**
     * Descarta el aviso `debug`: el espejo de stderr no lo lleva.
     *
     * @returns `undefined`; no hay nada que devolver.
     */
    debug: () => undefined,
    /**
     * Descarta el aviso `info`: el espejo de stderr no lo lleva.
     *
     * @returns `undefined`; no hay nada que devolver.
     */
    info: () => undefined,
    /**
     * Pasa el aviso `warn` al logger de destino, con sus campos.
     *
     * @param msg - Texto fijo del aviso.
     * @param fields - Campos de §13, si los hay.
     */
    warn: (msg: string, fields?: LogFields) => {
      logger.warn(msg, fields);
    },
    /**
     * Pasa el aviso `error` al logger de destino, con sus campos.
     *
     * @param msg - Texto fijo del aviso.
     * @param fields - Campos de §13, si los hay.
     */
    error: (msg: string, fields?: LogFields) => {
      logger.error(msg, fields);
    },
  };
}
