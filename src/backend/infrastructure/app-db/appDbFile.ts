// Archivo de la App DB en el SO (001 T042, §14, §10.7): solo el dueño lo lee y escribe, no se sigue un enlace
// simbólico y una base que no se puede escribir se informa antes de abrirla. Patrón: ninguno; son pasos del SO que
// usa openAppDb, y las pruebas los ejercitan contra archivos reales en una carpeta temporal.
import { accessSync, chmodSync, closeSync, constants, fsyncSync, lstatSync, mkdirSync, openSync } from 'node:fs';
import { dirname } from 'node:path';

import { err, ok, type Result } from '@shared/result';

import { storageCodeOf, withStorageCode, type AppDbOpenError } from './AppDbOpenError';

// La carpeta de datos es solo del dueño (§10.7), igual que la de logs.
const DATA_DIR_MODE = 0o700;

/** Permisos de la App DB, de sus archivos `-wal` y `-shm` y de sus copias `.bak-<versión>`. */
export const APP_DB_FILE_MODE = 0o600;
// Bits de grupo y otros: si alguno está prendido, el archivo no es solo del dueño.
const GROUP_AND_OTHER = 0o077;
// SQLite crea estos archivos junto a la base en modo WAL.
const COMPANION_SUFFIXES = ['', '-wal', '-shm'] as const;
// Windows no tiene `O_NOFOLLOW` ni permisos POSIX, aunque los tipos de Node declaren la constante.
const IS_WINDOWS = process.platform === 'win32';
const optionalFlags: { readonly O_NOFOLLOW?: number } = constants;
const CREATE_NEW = constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | (optionalFlags.O_NOFOLLOW ?? 0);
const READ_ONLY_CODES: ReadonlySet<string> = new Set(['EACCES', 'EPERM', 'EROFS']);

/**
 * Crea un archivo vacío solo para el dueño. Falla si ya existe: así nunca pisa una copia ni una base que no es nuestra.
 * En POSIX también falla si la ruta final es un enlace simbólico (`O_NOFOLLOW`), para que una base no se escriba a
 * través de un enlace que apunte fuera de la carpeta de datos.
 *
 * Complejidad: O(1) tiempo y memoria.
 *
 * @param path - Ruta del archivo nuevo.
 * @returns `undefined`.
 * @throws {Error} El error del SO (`EEXIST`, `ENOSPC`, `EACCES`…), con su código.
 */
export function createOwnerOnlyFile(path: string): void {
  closeSync(openSync(path, CREATE_NEW, APP_DB_FILE_MODE));
}

/**
 * Deja lista la carpeta de datos: la crea solo para el dueño si falta (con sus carpetas padre) y comprueba que se pueda
 * escribir, porque ahí van la App DB, sus `-wal` y `-shm` y las copias. Dos `core` que la crean a la vez no chocan:
 * `mkdir` recursivo no falla si ya existe.
 *
 * Complejidad: O(d) tiempo y O(1) memoria; d = carpetas de la ruta que faltan.
 *
 * @param dir - Carpeta de datos del usuario que eligió el shell.
 * @returns `ok`; `read_only` si no se puede escribir; `open_failed` con el código del SO si no se pudo crear o la ruta
 * no es una carpeta.
 */
export function prepareDataDir(dir: string): Result<void, AppDbOpenError> {
  try {
    mkdirSync(dir, { recursive: true, mode: DATA_DIR_MODE });
  } catch (error) {
    return err({ code: 'open_failed', ...withStorageCode(error) });
  }
  return checkWritable(dir);
}

/**
 * Deja lista la ruta de la App DB: la crea vacía si falta (un archivo vacío es una base SQLite vacía), rechaza un
 * enlace o algo que no es un archivo común y comprueba que el archivo y su carpeta se puedan escribir.
 *
 * Si otro proceso crea el archivo entre la consulta y la creación (`EEXIST` de `O_EXCL`), es el mismo caso que
 * encontrarlo ya creado: se vuelve a mirar qué hay y se sigue con eso, sin pisarlo. Así dos `core` que arrancan a la
 * vez no se ven como «carpeta no disponible»; quien llama decide después quién se queda con el bloqueo.
 *
 * Complejidad: O(1) tiempo y memoria.
 *
 * @param path - Ruta de la App DB.
 * @returns `ok` o `unsafe_path`, `read_only` u `open_failed`. No escribe nada en un archivo que ya existía.
 */
export function prepareAppDbFile(path: string): Result<void, AppDbOpenError> {
  try {
    const stats = lstatSync(path, { throwIfNoEntry: false });
    if (stats === undefined && !createUnlessPresent(path)) return prepareExisting(path);
    if (stats !== undefined && !stats.isFile()) return err({ code: 'unsafe_path' });
  } catch (error) {
    return err({ code: 'open_failed', ...withStorageCode(error) });
  }
  return checkWritable(path);
}

/**
 * Crea el archivo solo para el dueño, salvo que otro proceso lo haya creado antes.
 *
 * @param path - Ruta del archivo.
 * @returns `true` si lo creó; `false` si ya existía (`EEXIST`).
 * @throws {Error} Cualquier otro error del SO, con su código.
 */
function createUnlessPresent(path: string): boolean {
  try {
    createOwnerOnlyFile(path);
    return true;
  } catch (error) {
    if (storageCodeOf(error) === 'EEXIST') return false;
    throw error;
  }
}

/**
 * Valida una ruta que ya existe: tiene que ser un archivo común (no se sigue un enlace) que se pueda escribir.
 *
 * @param path - Ruta que otro proceso acaba de crear.
 * @returns `ok` o `unsafe_path`, `read_only` u `open_failed` (también si desapareció otra vez).
 */
function prepareExisting(path: string): Result<void, AppDbOpenError> {
  try {
    const stats = lstatSync(path, { throwIfNoEntry: false });
    if (stats === undefined) return err({ code: 'open_failed', storageCode: 'ENOENT' });
    if (!stats.isFile()) return err({ code: 'unsafe_path' });
  } catch (error) {
    return err({ code: 'open_failed', ...withStorageCode(error) });
  }
  return checkWritable(path);
}

/**
 * Comprueba que el archivo y su carpeta se puedan escribir (WAL crea `-wal` y `-shm` junto a la base), o la carpeta
 * sola si `path` es una carpeta.
 *
 * @param path - Ruta de la App DB o de la carpeta de datos, que ya existe.
 * @returns `ok`, `read_only` si el SO lo niega, u `open_failed` con el código si falla por otra causa.
 */
function checkWritable(path: string): Result<void, AppDbOpenError> {
  try {
    accessSync(path, constants.W_OK);
    if (lstatSync(path).isFile()) accessSync(dirname(path), constants.W_OK);
    return ok(undefined);
  } catch (error) {
    const { storageCode } = withStorageCode(error);
    if (storageCode !== undefined && READ_ONLY_CODES.has(storageCode)) return err({ code: 'read_only' });
    return err({ code: 'open_failed', ...withStorageCode(error) });
  }
}

/**
 * Quita los permisos de grupo y otros de la base y de sus archivos `-wal` y `-shm`, si existen. Nunca agrega permisos
 * y no sigue enlaces. Se llama antes y después de fijar WAL, porque SQLite crea `-wal` y `-shm` al cambiar el modo y
 * esos archivos nacen con los permisos del proceso. En Windows no hace nada: los permisos son ACL y los hereda la
 * carpeta de datos del usuario.
 *
 * @param path - Ruta de la App DB.
 * @returns `undefined`.
 * @throws {Error} El error del SO si `chmod` falla sobre un archivo que existe.
 */
export function restrictToOwner(path: string): void {
  if (IS_WINDOWS) return;
  for (const suffix of COMPANION_SUFFIXES) {
    const stats = lstatSync(`${path}${suffix}`, { throwIfNoEntry: false });
    if (stats?.isFile() === true && (stats.mode & GROUP_AND_OTHER) !== 0)
      chmodSync(`${path}${suffix}`, APP_DB_FILE_MODE);
  }
}

/**
 * Baja a disco el contenido de un archivo, o la entrada de una carpeta. Sin la carpeta, un `rename` puede perderse en
 * un corte de luz aunque el archivo ya esté completo.
 *
 * Complejidad: O(1) tiempo y memoria para quien llama; el `fsync` espera al disco.
 *
 * @param path - Archivo o carpeta. En Windows una carpeta no se puede abrir así, y se omite.
 * @param isDirectory - `true` si es la carpeta que contiene un archivo recién renombrado.
 * @returns `undefined`.
 * @throws {Error} El error del SO si `open` o `fsync` fallan.
 */
export function syncToDisk(path: string, isDirectory = false): void {
  if (isDirectory && IS_WINDOWS) return;
  const fd = openSync(path, constants.O_RDONLY);
  try {
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}
