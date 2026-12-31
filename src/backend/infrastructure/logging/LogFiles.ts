// Archivos de log de un proceso (001 T046, §13): `<dir>/<proceso>-YYYY-MM-DD.log` y `<dir>/runs/<runId>.log`, con el
// índice de rotación antes de `.log` (`core-2026-12-31.1.log`). Los archivos de Run abiertos tienen tope: al pasarlo se
// cierra el usado hace más tiempo, y se vuelve a abrir si llega otra línea de ese Run.
import { join } from 'node:path';

import type { Clock } from '@application/ports/Clock';

import type { LogFileSystem } from './LogFileSystem';
import { RotatingLogFile, type LogFileLimits, type LogFileTrouble } from './RotatingLogFile';

/** Partes de los archivos de un proceso. */
export interface LogFilesParts {
  readonly fs: LogFileSystem;
  readonly clock: Clock;
  /** Carpeta de logs que eligió el shell. */
  readonly dir: string;
  /** Prefijo del archivo del proceso (`core`, `engine`, `renderer`). */
  readonly name: string;
  readonly limits: LogFileLimits;
  readonly onTrouble: (trouble: LogFileTrouble) => void;
}

// Archivos de Run abiertos a la vez por proceso: un Run activo y algunos que terminaron hace poco.
export const MAX_OPEN_RUN_FILES = 8;

/**
 * Archivos de un proceso: el del proceso y uno por Run, con caché acotada.
 *
 * Contrato: `run(runId)` espera un `runId` ya validado (UUID v7), porque forma parte de la ruta. El archivo de un Run
 * rota solo por tamaño: su nombre es del Run, no del día.
 *
 * Complejidad: `run` O(1) tiempo; memoria O(MAX_OPEN_RUN_FILES · maxPendingBytes) en el peor caso.
 */
export class LogFiles {
  readonly main: RotatingLogFile;
  readonly #parts: LogFilesParts;
  // Orden de inserción = orden de uso: el primero es el usado hace más tiempo.
  readonly #runs = new Map<string, RotatingLogFile>();
  readonly #closing = new Set<Promise<void>>();

  /**
   * Prepara el archivo del proceso; no abre nada hasta la primera línea.
   *
   * @param parts - Sistema de archivos, reloj, carpeta, prefijo, topes y aviso de problemas.
   */
  constructor(parts: LogFilesParts) {
    this.#parts = parts;
    this.main = this.#file((day, index) => join(parts.dir, `${parts.name}-${day}${suffix(index)}.log`));
  }

  /**
   * Devuelve el archivo de un Run, y lo marca como el usado más recientemente.
   *
   * @param runId - Identificador ya validado.
   * @returns El archivo del Run.
   */
  run(runId: string): RotatingLogFile {
    const open = this.#runs.get(runId);
    if (open !== undefined) {
      this.#runs.delete(runId);
      this.#runs.set(runId, open);
      return open;
    }
    const file = this.#file((_day, index) => join(this.#parts.dir, 'runs', `${runId}${suffix(index)}.log`));
    this.#runs.set(runId, file);
    if (this.#runs.size > MAX_OPEN_RUN_FILES) this.#evictOldest();
    return file;
  }

  /**
   * Cierra el archivo de un Run que terminó. Si llega otra línea del Run, se vuelve a abrir al final del mismo archivo.
   *
   * @param runId - Identificador del Run.
   * @returns Promesa que se cumple con el archivo cerrado; nunca rechaza.
   */
  async closeRun(runId: string): Promise<void> {
    const file = this.#runs.get(runId);
    this.#runs.delete(runId);
    await file?.close();
  }

  /** Escribe lo pendiente y cierra todos los archivos. Nunca rechaza. */
  async close(): Promise<void> {
    const files = [this.main, ...this.#runs.values()];
    this.#runs.clear();
    await Promise.all([...files.map((file) => file.close()), ...this.#closing]);
  }

  /** Cierra en segundo plano el archivo de Run usado hace más tiempo. */
  #evictOldest(): void {
    const [oldest] = this.#runs;
    if (oldest === undefined) return;
    this.#runs.delete(oldest[0]);
    const closing = oldest[1].close();
    this.#closing.add(closing);
    void closing.then(() => this.#closing.delete(closing));
  }

  /**
   * Arma un archivo con las partes comunes y la regla de nombres dada.
   *
   * @param path - Ruta para un día y un índice.
   * @returns El archivo, todavía sin abrir.
   */
  #file(path: (day: string, index: number) => string): RotatingLogFile {
    const { fs, clock, limits, onTrouble } = this.#parts;
    return new RotatingLogFile({ fs, clock, path, limits, onTrouble });
  }
}

/**
 * Sufijo del índice de rotación: nada para el primero, `.N` para los demás.
 *
 * @param index - Índice de rotación.
 * @returns Sufijo.
 */
function suffix(index: number): string {
  return index === 0 ? '' : `.${String(index)}`;
}
