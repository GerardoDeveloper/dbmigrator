// Sistema de archivos de los logs (001 T046). Patrón: Adapter, porque deja a `node:fs/promises` detrás de la forma
// chica que usa `RotatingLogFile`; las pruebas le pasan un doble para simular disco lleno o una carpeta sin permiso.
import { constants } from 'node:fs';
import { lstat, mkdir, open } from 'node:fs/promises';

// Solo el dueño lee y escribe los archivos de log, y solo él entra a sus carpetas (§10.7).
export const LOG_FILE_MODE = 0o600;
const LOG_DIR_MODE = 0o700;

// Agregar al final sin seguir un enlace simbólico en el último tramo de la ruta. Windows no tiene `O_NOFOLLOW`, aunque
// los tipos de Node lo declaran siempre.
const optionalFlags: { readonly O_NOFOLLOW?: number } = constants;
const APPEND_EXISTING = constants.O_WRONLY | constants.O_APPEND | (optionalFlags.O_NOFOLLOW ?? 0);
const APPEND_OR_CREATE = APPEND_EXISTING | constants.O_CREAT;

/** Archivo de log abierto para agregar al final. */
export interface LogFileHandle {
  write(data: Uint8Array): Promise<{ readonly bytesWritten: number }>;
  stat(): Promise<{ readonly size: number; readonly mode: number }>;
  chmod(mode: number): Promise<void>;
  close(): Promise<void>;
}

/** Cómo abrir: creando el archivo si falta, o solo si ya existe (para buscar el último archivo rotado). */
export type LogFileOpenMode = 'create' | 'existing';

/** Lo que los logs necesitan del sistema de archivos. */
export interface LogFileSystem {
  /** Crea la carpeta y sus padres, con `LOG_DIR_MODE`; no falla si ya existe. Falla si la carpeta es un enlace. */
  mkdir(path: string): Promise<void>;
  /**
   * Abre el archivo para agregar al final (`O_APPEND`). Con `create` (lo predeterminado) lo crea con `LOG_FILE_MODE`
   * si no existe; con `existing` falla si no existe. Falla si el archivo es un enlace simbólico, donde el SO lo permite.
   */
  open(path: string, mode?: LogFileOpenMode): Promise<LogFileHandle>;
}

/**
 * Sistema de archivos real, sobre `node:fs/promises`.
 *
 * Porqué: `O_APPEND` hace que cada escritura vaya al final aunque otro proceso escriba el mismo archivo (el log de un
 * Run lo escriben `core` y `engine`), y que una escritura no pise a la otra. `O_NOFOLLOW` y la carpeta sin enlace
 * evitan que un enlace plantado lleve las líneas a otro archivo.
 */
export const nodeLogFileSystem = {
  mkdir: async (path: string): Promise<void> => {
    await mkdir(path, { recursive: true, mode: LOG_DIR_MODE });
    if ((await lstat(path)).isSymbolicLink()) throw new Error('log folder is a symbolic link');
  },
  open: (path: string, mode: LogFileOpenMode = 'create'): Promise<LogFileHandle> =>
    open(path, mode === 'create' ? APPEND_OR_CREATE : APPEND_EXISTING, LOG_FILE_MODE),
} satisfies LogFileSystem;
