// Errores esperados al abrir y migrar la App DB (001 T042, §26.1 paso 4, §26.3, FR-020). Son códigos de una lista
// cerrada: el arranque (T043) arma el diálogo con ellos y nunca muestra el mensaje de SQLite o del SO (L-019).
import type { InvalidMigrationsError } from './AppDbMigration';

/**
 * Por qué no se pudo abrir la App DB. Salvo `migration_failed` y `aborted`, la base no se escribió. Con
 * `migration_failed`, la migración en curso se deshizo. `aborted` puede llegar entre migraciones: entonces las que ya
 * hicieron `COMMIT` quedan aplicadas. En todos los casos el archivo queda en la última versión confirmada.
 *
 * - `unsafe_path`: la ruta es un enlace simbólico o no es un archivo común.
 * - `read_only`: el archivo o su carpeta no se pueden escribir.
 * - `open_failed`: SQLite o el SO no abrieron el archivo, o no aceptaron `journal_mode=WAL`.
 * - `not_a_database` / `corrupt`: el archivo no es SQLite, o lo es pero está dañado.
 * - `unrecognized_database`: es SQLite pero no es una App DB (tablas sin `schema_version`, o `schema_version` con
 *   otra cosa que una fila entera no negativa).
 * - `invalid_migrations`: la lista de migraciones está mal armada; es un defecto de quien arma la app, no del usuario.
 * - `backup_failed`: no se pudo tomar o publicar la copia `.bak-<versión>` (disco o permisos). La base no se migró.
 * - `newer_schema`: la base es de una app más nueva (*downgrade*); no se toca.
 * - `migration_failed`: una migración falló y se deshizo; la copia `.bak-<versión>` queda junto a la base.
 * - `concurrent_change`: otra conexión migró la base mientras se hacía la copia, más veces que el tope de reintentos,
 *   y todavía quedan migraciones pendientes.
 * - `aborted`: la señal se disparó antes de la copia o entre migraciones.
 */
export type AppDbOpenError =
  | InvalidMigrationsError
  | { readonly code: 'unsafe_path' | 'read_only' | 'not_a_database' | 'corrupt' | 'unrecognized_database' }
  | { readonly code: 'concurrent_change' | 'aborted' }
  | { readonly code: 'open_failed' | 'backup_failed'; readonly storageCode?: string }
  | { readonly code: 'newer_schema'; readonly found: number; readonly supported: number }
  | { readonly code: 'migration_failed'; readonly version: number; readonly storageCode?: string };

// Códigos de SQLite (`SQLITE_FULL`, `SQLITE_IOERR_WRITE`) y del SO (`ENOSPC`, `EACCES`). Cualquier otra cosa no sale.
const KNOWN_CODE = /^(?:SQLITE_[A-Z_]{1,40}|E[A-Z]{1,20})$/u;

/**
 * Extrae el código de un error de SQLite o del SO, solo si tiene la forma de un código conocido.
 *
 * @param error - Lo que se capturó; puede ser cualquier cosa.
 * @returns El código, o `undefined`. Nunca el mensaje, que puede traer SQL o rutas.
 */
export function storageCodeOf(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  let code: unknown;
  try {
    // Un getter o un Proxy hostil puede lanzar al leer `code`: un error así no trae un código del almacén.
    code = 'code' in error ? error.code : undefined;
  } catch {
    return undefined;
  }
  return typeof code === 'string' && KNOWN_CODE.test(code) ? code : undefined;
}

/**
 * Agrega `storageCode` a un error solo si hay código, para respetar `exactOptionalPropertyTypes`.
 *
 * @param error - Lo que se capturó.
 * @returns `{ storageCode }` o un objeto vacío.
 */
export function withStorageCode(error: unknown): { readonly storageCode?: string } {
  const storageCode = storageCodeOf(error);
  return storageCode === undefined ? {} : { storageCode };
}

// Códigos primarios de SQLite que dicen que el archivo no es una base o que está dañado.
const NOT_A_DATABASE: ReadonlySet<string> = new Set(['SQLITE_NOTADB']);
const CORRUPT: ReadonlySet<string> = new Set([
  'SQLITE_CORRUPT',
  'SQLITE_CORRUPT_VTAB',
  'SQLITE_CORRUPT_SEQUENCE',
  'SQLITE_CORRUPT_INDEX',
]);

/**
 * Traduce un error al leer por primera vez la base.
 *
 * @param error - Lo que lanzó better-sqlite3.
 * @returns `not_a_database`, `corrupt` u `open_failed` con el código.
 */
export function readFailure(error: unknown): AppDbOpenError {
  const storageCode = storageCodeOf(error);
  if (storageCode !== undefined && NOT_A_DATABASE.has(storageCode)) return { code: 'not_a_database' };
  if (storageCode !== undefined && CORRUPT.has(storageCode)) return { code: 'corrupt' };
  return { code: 'open_failed', ...withStorageCode(error) };
}

/**
 * Qué dice un código del almacén o del SO que importa para el usuario: disco lleno, sin permiso, o el archivo tomado
 * por otra conexión (`locked`: con el bloqueo de la carpeta en la mano, lo más probable es otro `core` vivo que perdió
 * el archivo `dbmigrator.lock`, o una herramienta externa con la base abierta).
 */
export type StorageCondition = 'disk_full' | 'permission_denied' | 'locked';

const DISK_FULL: ReadonlySet<string> = new Set(['ENOSPC', 'EDQUOT', 'SQLITE_FULL']);
const PERMISSION_DENIED: ReadonlySet<string> = new Set([
  'EACCES',
  'EPERM',
  'EROFS',
  'SQLITE_PERM',
  'SQLITE_READONLY',
  'SQLITE_READONLY_DIRECTORY',
  'SQLITE_READONLY_CANTINIT',
  'SQLITE_READONLY_CANTLOCK',
]);

// Códigos de SQLite (primarios y extendidos) que dicen que otra conexión tiene el archivo bloqueado.
const LOCKED: ReadonlySet<string> = new Set([
  'SQLITE_BUSY',
  'SQLITE_BUSY_RECOVERY',
  'SQLITE_BUSY_SNAPSHOT',
  'SQLITE_BUSY_TIMEOUT',
  'SQLITE_LOCKED',
  'SQLITE_LOCKED_SHAREDCACHE',
]);

/**
 * Dice si lo que lanzó SQLite es que otra conexión tiene el archivo bloqueado.
 *
 * Complejidad: O(1) tiempo y memoria.
 *
 * @param error - Lo que se capturó; puede ser cualquier cosa.
 * @returns `true` con `SQLITE_BUSY` o `SQLITE_LOCKED` (y sus códigos extendidos).
 */
export function isLockedByOther(error: unknown): boolean {
  const code = storageCodeOf(error);
  return code !== undefined && LOCKED.has(code);
}

/**
 * Lee del `storageCode` de un error si dice disco lleno, falta de permiso o archivo tomado por otra conexión. Así quien
 * arma el mensaje para el usuario no necesita conocer los códigos de SQLite ni del SO.
 *
 * Complejidad: O(1) tiempo y memoria.
 *
 * @param error - Error de la App DB o del bloqueo de la carpeta.
 * @returns `disk_full`, `permission_denied`, `locked` o `undefined` si el código no dice ninguna (o no hay código).
 */
export function storageConditionOf(error: AppDbOpenError): StorageCondition | undefined {
  const storageCode = 'storageCode' in error ? error.storageCode : undefined;
  if (storageCode === undefined) return undefined;
  if (DISK_FULL.has(storageCode)) return 'disk_full';
  if (PERMISSION_DENIED.has(storageCode)) return 'permission_denied';
  return LOCKED.has(storageCode) ? 'locked' : undefined;
}
