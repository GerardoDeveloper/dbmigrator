// Sistema de archivos de los logs (001 T046). Patrón: Adapter, porque deja a `node:fs/promises` detrás de la forma
// chica que usa `RotatingLogFile`; las pruebas le pasan un doble para simular disco lleno o una carpeta sin permiso.
import { mkdir, open } from 'node:fs/promises';

// Solo el dueño lee y escribe los archivos de log, y solo él entra a sus carpetas (§10.7).
export const LOG_FILE_MODE = 0o600;
const LOG_DIR_MODE = 0o700;

/** Archivo de log abierto para agregar al final. */
export interface LogFileHandle {
  write(data: Uint8Array): Promise<{ readonly bytesWritten: number }>;
  stat(): Promise<{ readonly size: number; readonly mode: number }>;
  chmod(mode: number): Promise<void>;
  close(): Promise<void>;
}

/** Lo que los logs necesitan del sistema de archivos. */
export interface LogFileSystem {
  /** Crea la carpeta y sus padres, con `LOG_DIR_MODE`; no falla si ya existe. */
  mkdir(path: string): Promise<void>;
  /** Abre el archivo para agregar al final (`O_APPEND`), y lo crea con `LOG_FILE_MODE` si no existe. */
  open(path: string): Promise<LogFileHandle>;
}

/**
 * Sistema de archivos real, sobre `node:fs/promises`.
 *
 * Porqué: `O_APPEND` hace que cada escritura vaya al final aunque otro proceso escriba el mismo archivo (el log de un
 * Run lo escriben `core` y `engine`), y que una escritura no pise a la otra.
 */
export const nodeLogFileSystem = {
  mkdir: async (path: string): Promise<void> => {
    await mkdir(path, { recursive: true, mode: LOG_DIR_MODE });
  },
  open: (path: string): Promise<LogFileHandle> => open(path, 'a', LOG_FILE_MODE),
} satisfies LogFileSystem;
