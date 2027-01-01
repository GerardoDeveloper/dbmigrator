// Archivos de log de un proceso (001 T046, §13): `<dir>/<proceso>-YYYY-MM-DD.log` y `<dir>/runs/<runId>.log`, con el
// índice de rotación antes de `.log` (`core-2026-12-31.1.log`). Los archivos de Run abiertos tienen tope: al pasarlo se
// suelta el usado hace más tiempo, y se vuelve a abrir si llega otra línea de ese Run.
import { join } from 'node:path';

import type { Clock } from '@application/ports/Clock';
import { parseIdentifier } from '@domain/value-objects/Identifier';

import type { LogFileSystem } from './LogFileSystem';
import type { LineSink } from './PinoLogWriter';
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
// Archivos de Run en memoria, abiertos o soltándose: con el disco colgado, un archivo soltado retiene su lote.
const MAX_TRACKED_RUN_FILES = 2 * MAX_OPEN_RUN_FILES;

/** Destino de las líneas de un Run. */
export interface RunLogFile extends LineSink {
  /** Espera a que se escriba (o se descarte) todo lo encolado hasta ahora. Nunca rechaza. */
  flush(): Promise<void>;
}

/**
 * Destino que no hace nada: lo que llega después de `close`.
 *
 * Porqué: tras `close` una línea tardía no tiene archivo donde caer; descartarla evita que un `write` lance y tire el
 * proceso por un aviso de log.
 */
const DISCARD: RunLogFile = {
  /**
   * Descarta la línea sin escribirla ni avisar.
   *
   * Efectos: ninguno. Complejidad: O(1) tiempo y memoria.
   *
   * @returns `undefined`; no hay nada que devolver.
   */
  write: () => undefined,
  /**
   * No hay nada pendiente que esperar.
   *
   * @returns Promesa ya cumplida; nunca rechaza.
   */
  flush: () => Promise.resolve(),
};

/** Archivo de Run que se está soltando, con la promesa de esa vez. */
interface Releasing {
  readonly file: RotatingLogFile;
  readonly done: Promise<void>;
}

/**
 * Archivos de un proceso: el del proceso y uno por Run, con caché acotada.
 *
 * Contrato: `run(runId)` descarta las líneas de un `runId` que no es un UUID v7, porque forma parte de la ruta. El archivo de un Run
 * rota solo por tamaño: su nombre es del Run, no del día. Hay un solo objeto por Run mientras esté en memoria: al
 * desalojarlo se suelta su archivo, y si llega otra línea mientras todavía se suelta, vuelve el mismo objeto, que la
 * escribe después de las anteriores. Así nunca hay dos escrituras en vuelo sobre el archivo de un Run. Con
 * `MAX_TRACKED_RUN_FILES` en memoria (disco colgado), las líneas de un Run nuevo se descartan y se avisa.
 *
 * Complejidad: `run` O(1) tiempo; memoria O(MAX_OPEN_RUN_FILES · maxPendingBytes) en el peor caso.
 */
export class LogFiles {
  readonly main: RotatingLogFile;
  readonly #parts: LogFilesParts;
  // Orden de inserción = orden de uso: el primero es el usado hace más tiempo.
  readonly #runs = new Map<string, RotatingLogFile>();
  readonly #releasing = new Map<string, Releasing>();
  readonly #overflow: RunLogFile = {
    /**
     * Descarta una línea de un Run que no tiene archivo porque ya hay `MAX_TRACKED_RUN_FILES` en memoria.
     *
     * Porqué: con el disco colgado, abrir un archivo más retendría más lotes; se pierde la línea y se avisa una sola vez
     * por episodio (ver `#warnOverflow`). Efectos: a lo sumo un aviso a `onTrouble`. Complejidad: O(1).
     */
    write: () => {
      this.#warnOverflow();
    },
    /**
     * No hay nada pendiente que esperar en este destino.
     *
     * @returns Promesa ya cumplida; nunca rechaza.
     */
    flush: () => Promise.resolve(),
  };
  #overflowWarned = false;
  #closed = false;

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
   * Devuelve el destino de un Run, y lo marca como el usado más recientemente.
   *
   * @param runId - Identificador del Run; uno que no es un UUID v7 no abre archivo.
   * @returns El archivo del Run. Si el destino ya se cerró o el `runId` no es un UUID v7, devuelve uno que descarta en
   * silencio. Si ya hay `MAX_TRACKED_RUN_FILES` en memoria, devuelve uno que avisa una vez con `lines-dropped`.
   */
  run(runId: string): RunLogFile {
    if (this.#closed) return DISCARD;
    const known = this.#runs.get(runId) ?? this.#releasing.get(runId)?.file;
    // El `runId` forma parte de la ruta: uno que no es un UUID v7 (`../x`) no abre nada, aunque el llamador no lo valide.
    if (known === undefined && !parseIdentifier('RunId', runId).ok) return DISCARD;
    const file = known ?? this.#newRun(runId);
    if (file === undefined) return this.#overflow;
    this.#releasing.delete(runId);
    this.#runs.delete(runId);
    this.#runs.set(runId, file);
    if (this.#runs.size > MAX_OPEN_RUN_FILES) {
      const [oldest] = this.#runs;
      if (oldest !== undefined) this.#release(oldest[0], oldest[1]);
    }
    return file;
  }

  /**
   * Suelta el archivo de un Run que terminó. Si llega otra línea del Run, se vuelve a abrir al final del mismo archivo.
   *
   * @param runId - Identificador del Run.
   * @returns Promesa que se cumple con el archivo cerrado; nunca rechaza.
   */
  async closeRun(runId: string): Promise<void> {
    const open = this.#runs.get(runId);
    if (open !== undefined) this.#release(runId, open);
    await this.#releasing.get(runId)?.done;
  }

  /**
   * Escribe lo pendiente y cierra todos los archivos; lo que llegue después se descarta. Nunca rechaza.
   *
   * Complejidad: O(MAX_TRACKED_RUN_FILES) tiempo y memoria.
   */
  async close(): Promise<void> {
    this.#closed = true;
    const files = [this.main, ...this.#runs.values()];
    for (const { file } of this.#releasing.values()) files.push(file);
    this.#runs.clear();
    this.#releasing.clear();
    await Promise.all(files.map((file) => file.close()));
  }

  /**
   * Arma el archivo de un Run nuevo, si queda lugar en memoria.
   *
   * @param runId - Identificador ya validado.
   * @returns El archivo, o `undefined` si ya hay `MAX_TRACKED_RUN_FILES`.
   */
  #newRun(runId: string): RotatingLogFile | undefined {
    if (this.#runs.size + this.#releasing.size >= MAX_TRACKED_RUN_FILES) return undefined;
    return this.#file((_day, index) => join(this.#parts.dir, 'runs', `${runId}${suffix(index)}.log`));
  }

  /**
   * Saca un Run de los abiertos y suelta su archivo en segundo plano; queda en memoria hasta terminar de soltarlo.
   *
   * @param runId - Identificador del Run.
   * @param file - Su archivo.
   */
  #release(runId: string, file: RotatingLogFile): void {
    this.#runs.delete(runId);
    const done = file.release();
    this.#releasing.set(runId, { file, done });
    void done.then(() => {
      // Si el Run volvió y se soltó otra vez, la entrada es de esa otra vez y no se toca.
      if (this.#releasing.get(runId)?.done !== done) return;
      this.#releasing.delete(runId);
      // Recién ahora hay lugar para un Run nuevo: un descarte posterior es otro episodio y se vuelve a avisar.
      this.#overflowWarned = false;
    });
  }

  /** Avisa una vez por episodio que se descartan líneas por tener la memoria de archivos llena. */
  #warnOverflow(): void {
    if (this.#overflowWarned) return;
    this.#overflowWarned = true;
    try {
      this.#parts.onTrouble('lines-dropped');
    } catch {
      // El aviso es accesorio: si falla, los logs siguen.
    }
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
