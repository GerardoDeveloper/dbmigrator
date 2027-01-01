// Sistema de archivos de los logs (001 T046). Patrón: Adapter, porque deja a `node:fs/promises` detrás de la forma
// chica que usa `RotatingLogFile`; las pruebas le pasan un doble para simular disco lleno o una carpeta sin permiso.
import { constants } from 'node:fs';
import { chmod, lstat, mkdir, open } from 'node:fs/promises';

// Solo el dueño lee y escribe los archivos de log, y solo él entra a sus carpetas (§10.7).
export const LOG_FILE_MODE = 0o600;
const LOG_DIR_MODE = 0o700;
const GROUP_AND_OTHER_BITS = 0o077;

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
  /**
   * Crea la carpeta de logs y sus padres, y comprueba que no sea un enlace simbólico.
   *
   * Porqué: la carpeta la eligió el shell; si fuera un enlace, las líneas irían a otro lugar. Se chequea después de
   * crearla porque `mkdir` con `recursive` no dice si el último tramo es un enlace.
   *
   * @param path - Carpeta de logs, absoluta.
   * @throws {Error} Si la carpeta es un enlace simbólico (el mensaje es fijo, sin la ruta), o si el SO no la crea.
   *
   * Efectos: E/S de disco; deja la carpeta en `LOG_DIR_MODE` si ya existía con permisos de grupo u otros.
   * Idempotencia: sí, no falla si la carpeta ya existe.
   */
  mkdir: async (path: string): Promise<void> => {
    await mkdir(path, { recursive: true, mode: LOG_DIR_MODE });
    const folder = await lstat(path);
    if (folder.isSymbolicLink()) throw new Error('log folder is a symbolic link');
    // `mkdir` no toca una carpeta que ya existía: si otros podían entrar, se les quitan los permisos (§10.7).
    if ((folder.mode & GROUP_AND_OTHER_BITS) !== 0) await chmod(path, LOG_DIR_MODE);
  },
  /**
   * Abre un archivo de log para agregar al final, con el modo que pide el llamador.
   *
   * Porqué: `create` crea el archivo con `LOG_FILE_MODE` si falta, y `existing` sirve para buscar el último archivo
   * rotado sin crear ninguno. El modo de creación solo vale cuando el archivo es nuevo: si ya existía con más permisos,
   * `RotatingLogFile` le quita los bits de grupo y de otros.
   *
   * @param path - Ruta del archivo, absoluta.
   * @param mode - `create` (lo predeterminado) o `existing`.
   * @returns El archivo abierto para agregar al final.
   * @throws {Error} Si el archivo no existe con `existing`, si es un enlace simbólico o si el SO no lo abre.
   *
   * Efectos: E/S de disco, y crea el archivo con `create` si falta.
   */
  open: (path: string, mode: LogFileOpenMode = 'create'): Promise<LogFileHandle> =>
    open(path, mode === 'create' ? APPEND_OR_CREATE : APPEND_EXISTING, LOG_FILE_MODE),
} satisfies LogFileSystem;
