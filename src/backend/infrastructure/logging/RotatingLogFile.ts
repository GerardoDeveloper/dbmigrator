// Destino de un archivo de log con rotación (001 T046, §13): por tamaño (10 MB por defecto) y por día UTC, con el reloj
// inyectado. Escribe en segundo plano, de a un lote por vez, sin bloquear el hilo de eventos. Nunca lanza: un disco
// lleno o una carpeta sin permiso descartan líneas y lo avisan una vez por episodio, sin tirar el proceso ni tocar
// stdout. Patrón: ninguno más que el Adapter del sistema de archivos que recibe; el código simple alcanza.
import { dirname } from 'node:path';

import type { Clock } from '@application/ports/Clock';

import { LOG_FILE_MODE, type LogFileHandle, type LogFileSystem } from './LogFileSystem';

/** Problema que el destino avisa: una escritura falló o se descartaron líneas por falta de lugar en memoria. */
export type LogFileTrouble = 'write-failed' | 'lines-dropped';

/** Topes de un archivo de log. */
export interface LogFileLimits {
  /** Tamaño a partir del cual se pasa al archivo siguiente. */
  readonly maxFileBytes: number;
  /** Bytes que pueden esperar en memoria; lo que pasa de acá se descarta. */
  readonly maxPendingBytes: number;
}

/** Partes de un destino. */
export interface RotatingLogFileParts {
  readonly fs: LogFileSystem;
  readonly clock: Clock;
  /** Ruta del archivo para un día UTC (`YYYY-MM-DD`) y un índice de rotación (0 el primero). */
  readonly path: (day: string, index: number) => string;
  readonly limits: LogFileLimits;
  /** Aviso de un problema, una vez por episodio (hasta la próxima escritura buena). No debe lanzar. */
  readonly onTrouble: (trouble: LogFileTrouble) => void;
}

// Tope de archivos por día: evita un bucle sin fin si todos los nombres ya están llenos.
const MAX_ROTATION_INDEX = 10_000;
// Día que se usa si el reloj da un valor inválido y todavía no hubo uno válido.
const INVALID_DAY = 'invalid-date';
// Largo de `YYYY-MM-DD` al principio del formato ISO.
const DAY_LENGTH = 10;
// Permisos de grupo y otros: si un archivo que ya existía los tiene, se le quitan.
const GROUP_AND_OTHER_BITS = 0o077;

/**
 * Archivo de log que rota por tamaño y por día UTC.
 *
 * Contrato: `write` encola una línea completa (con su `\n`) y vuelve enseguida; las líneas se escriben en orden, de a
 * un lote por vez, con `O_APPEND`, y un solo trabajador toca el archivo, así que nunca hay dos escrituras en vuelo.
 * Antes de cada lote mira el tamaño real del archivo (otro proceso puede escribir el mismo) y, si el lote no entra en
 * `maxFileBytes`, pasa al índice siguiente; un lote siempre entra en un archivo vacío. Al abrir sigue en el último
 * índice que ya existe, nunca en uno anterior con lugar: el índice no vuelve atrás mientras el nombre sea el mismo.
 * Al cambiar el día UTC vuelve al índice 0 solo si el nombre cambia con el día (el archivo de un Run no lo lleva).
 *
 * Ciclo de vida: sin abrir → abierto → `release` (escribe lo encolado y suelta el archivo; una línea nueva lo vuelve
 * a abrir, después de las anteriores) → `close` (igual, y no acepta más líneas).
 *
 * Fallas: una escritura que falla descarta su lote y cierra el archivo; el lote siguiente vuelve a abrirlo. Una
 * escritura parcial (disco lleno) deja una línea cortada: la escritura buena siguiente empieza con `\n` para que la
 * línea nueva no quede pegada. Con más de `maxPendingBytes` esperando, las líneas nuevas se descartan.
 *
 * Qué se pierde en un corte: lo que espera en memoria (hasta `maxPendingBytes`) y lo que el SO no bajó a disco; no se
 * hace `fsync`, porque los logs son técnicos y la fuente de verdad es el TraceStore.
 *
 * Complejidad: `write` O(m) tiempo; m = bytes de la línea. Memoria O(maxPendingBytes).
 */
export class RotatingLogFile {
  readonly #parts: RotatingLogFileParts;
  #pending: string[] = [];
  #pendingBytes = 0;
  #draining: Promise<void> | null = null;
  #handle: LogFileHandle | null = null;
  #day: string | null = null;
  #index = 0;
  #torn = false;
  #troubled = false;
  #releaseWanted = false;
  #closed = false;

  /**
   * Guarda las partes; no abre nada hasta la primera línea.
   *
   * @param parts - Sistema de archivos, reloj, nombres, topes y aviso de problemas.
   */
  constructor(parts: RotatingLogFileParts) {
    this.#parts = parts;
  }

  /**
   * Encola una línea. Nunca lanza; después de `close` no hace nada.
   *
   * @param line - Línea completa, terminada en `\n`.
   */
  write(line: string): void {
    if (this.#closed) return;
    const bytes = Buffer.byteLength(line);
    if (this.#pendingBytes + bytes > this.#parts.limits.maxPendingBytes) {
      this.#trouble('lines-dropped');
      return;
    }
    this.#pending.push(line);
    this.#pendingBytes += bytes;
    this.#draining ??= this.#drain();
  }

  /** Espera a que se escriba (o se descarte) todo lo encolado hasta ahora. Nunca rechaza. */
  async flush(): Promise<void> {
    while (this.#draining !== null) await this.#draining;
  }

  /** Escribe lo que espera y suelta el archivo; una línea posterior lo vuelve a abrir. Nunca rechaza. */
  async release(): Promise<void> {
    this.#releaseWanted = true;
    this.#draining ??= this.#drain();
    await this.flush();
  }

  /** Deja de aceptar líneas, escribe lo que espera y cierra el archivo. Nunca rechaza. */
  async close(): Promise<void> {
    this.#closed = true;
    await this.release();
  }

  /** Único trabajador del archivo: escribe los lotes en orden y, con la cola vacía, suelta el archivo si se pidió. */
  async #drain(): Promise<void> {
    for (;;) {
      if (this.#pending.length > 0) {
        const batch = this.#pending.join('');
        this.#pending = [];
        this.#pendingBytes = 0;
        await this.#writeBatch(batch);
      } else if (this.#releaseWanted) {
        this.#releaseWanted = false;
        await this.#closeHandle();
      } else {
        break;
      }
    }
    this.#draining = null;
  }

  /**
   * Escribe un lote en el archivo que le toca. Si falla, descarta el lote y cierra el archivo.
   *
   * @param batch - Líneas completas, ya unidas.
   */
  async #writeBatch(batch: string): Promise<void> {
    let writing = false;
    try {
      const data = Buffer.from(this.#torn ? `\n${batch}` : batch);
      const handle = await this.#target(data.length);
      writing = true;
      const { bytesWritten } = await handle.write(data);
      if (bytesWritten < data.length) throw new Error('partial write');
      this.#torn = false;
      this.#troubled = false;
    } catch {
      // Una escritura que falló pudo dejar una línea cortada: la próxima empieza con `\n` para no pegarse a ella.
      if (writing) this.#torn = true;
      // El error del SO puede citar la ruta; no se registra. Se descarta el lote y se reabre en el siguiente.
      await this.#closeHandle();
      this.#trouble('write-failed');
    }
  }

  /**
   * Devuelve el archivo donde entra un lote de `incoming` bytes, rotando si hace falta.
   *
   * @param incoming - Bytes del lote.
   * @returns El archivo abierto.
   */
  async #target(incoming: number): Promise<LogFileHandle> {
    const day = this.#today();
    const sameName =
      this.#day !== null && this.#parts.path(day, this.#index) === this.#parts.path(this.#day, this.#index);
    if (!sameName) this.#index = 0;
    if (this.#handle !== null && sameName) {
      const { size } = await this.#handle.stat();
      if (fits(size, incoming, this.#parts.limits.maxFileBytes)) {
        this.#day = day;
        return this.#handle;
      }
      this.#index += 1;
    }
    await this.#closeHandle();
    return this.#open(day, incoming);
  }

  /**
   * Abre, desde el último archivo que ya existe, el primero donde entra el lote.
   *
   * Complejidad: O(k) aperturas; k = archivos que se agregaron o se saltean desde la apertura anterior. Como el índice
   * nunca baja con el mismo nombre, el total en la vida del destino es O(índice final + aperturas), no O(k) por línea.
   *
   * @param day - Día UTC.
   * @param incoming - Bytes del lote.
   * @returns El archivo abierto.
   * @throws {Error} Si no hay lugar para el lote hasta `MAX_ROTATION_INDEX` (`rotation exhausted`), o si el SO falla al
   * crear la carpeta o abrir el archivo. `#writeBatch` atrapa ambos casos: descarta el lote y avisa `write-failed`.
   */
  async #open(day: string, incoming: number): Promise<LogFileHandle> {
    await this.#parts.fs.mkdir(dirname(this.#parts.path(day, this.#index)));
    await this.#skipToLast(day);
    for (; this.#index <= MAX_ROTATION_INDEX; this.#index += 1) {
      const handle = await this.#parts.fs.open(this.#parts.path(day, this.#index), 'create');
      const { size, mode } = await handle.stat();
      if (fits(size, incoming, this.#parts.limits.maxFileBytes)) {
        // El modo de `open` vale solo al crear: un archivo que ya existía con más permisos se cierra al dueño.
        if ((mode & GROUP_AND_OTHER_BITS) !== 0) await handle.chmod(LOG_FILE_MODE);
        this.#handle = handle;
        this.#day = day;
        return handle;
      }
      await handle.close();
    }
    throw new Error('rotation exhausted');
  }

  /**
   * Avanza el índice hasta el último archivo que ya tiene líneas (lo pudo llenar este proceso antes de reiniciar u otro
   * proceso que escribe el mismo archivo), sin crear ninguno. Un archivo vacío no tiene líneas que quedar desordenadas.
   *
   * Complejidad: O(k) aperturas; k = archivos con líneas después del índice actual.
   *
   * @param day - Día UTC.
   */
  async #skipToLast(day: string): Promise<void> {
    while (this.#index < MAX_ROTATION_INDEX && (await this.#hasLines(this.#parts.path(day, this.#index + 1)))) {
      this.#index += 1;
    }
  }

  /**
   * Dice si un archivo existe y tiene algo escrito, abriéndolo sin crearlo.
   *
   * @param path - Ruta del archivo.
   * @returns `true` si tiene bytes; un error cuenta como que no, y la apertura real lo vuelve a ver.
   */
  async #hasLines(path: string): Promise<boolean> {
    let handle: LogFileHandle;
    try {
      handle = await this.#parts.fs.open(path, 'existing');
    } catch {
      return false;
    }
    try {
      return (await handle.stat()).size > 0;
    } catch {
      return false;
    } finally {
      // Solo se abrió para mirar: si cerrarlo falla, no cambia la respuesta.
      await handle.close().catch(() => undefined);
    }
  }

  /** Cierra el archivo abierto, si hay uno, sin dejar salir errores. */
  async #closeHandle(): Promise<void> {
    const handle = this.#handle;
    this.#handle = null;
    try {
      await handle?.close();
    } catch {
      // Cerrar un archivo que ya falló puede fallar otra vez; no hay nada más que hacer con él.
    }
  }

  /**
   * Día UTC del reloj, en formato `YYYY-MM-DD`.
   *
   * Porqué: el día del nombre del archivo sale del reloj inyectado, no de `Date.now()`, para que las pruebas lo fijen.
   * Con un reloj inválido no se rota: se sigue con el último día válido, o con `invalid-date` si nunca hubo uno.
   *
   * @returns Día UTC del reloj, o el último día válido.
   */
  #today(): string {
    const date = new Date(this.#parts.clock.now());
    if (Number.isNaN(date.getTime())) return this.#day ?? INVALID_DAY;
    return date.toISOString().slice(0, DAY_LENGTH);
  }

  /**
   * Avisa un problema la primera vez en el episodio. El aviso no puede tirar el destino.
   *
   * @param trouble - Qué pasó.
   */
  #trouble(trouble: LogFileTrouble): void {
    if (this.#troubled) return;
    this.#troubled = true;
    try {
      this.#parts.onTrouble(trouble);
    } catch {
      // El aviso es accesorio: si falla, el destino sigue.
    }
  }
}

/**
 * Dice si un lote entra en un archivo: siempre en uno vacío, y en uno con datos si no pasa del tope.
 *
 * @param size - Tamaño actual del archivo.
 * @param incoming - Bytes del lote.
 * @param max - Tope del archivo.
 * @returns `true` si el lote va en ese archivo.
 */
function fits(size: number, incoming: number, max: number): boolean {
  return size === 0 || size + incoming <= max;
}
