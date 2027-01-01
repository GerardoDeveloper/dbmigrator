// Bloqueo de la carpeta de datos (001 T043 y T041, §26.1 paso 1, historia 6 escenario 1). La instancia única la
// garantiza el shell (012 FR-004); esto es la defensa de `core` si el shell falla: un segundo `core` sobre la misma
// carpeta no abre la App DB. Son dos bloqueos que suelta el SO cuando el proceso muere (un `kill -9` no deja un bloqueo
// viejo que haya que adivinar por PID): una transacción exclusiva de SQLite sobre `dbmigrator.lock`, que cubre la
// carpeta antes de que exista la App DB, y, con la App DB abierta, su conexión en `locking_mode = EXCLUSIVE`
// (`holdAppDb`), que ata el bloqueo a la base misma: borrar o reemplazar `dbmigrator.lock` no deja entrar a otro `core`
// sobre la misma base. Patrón: Adapter, porque deja a better-sqlite3 detrás de una clase con `Result` y códigos
// cerrados.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import Sqlite, { type Database } from 'better-sqlite3';

import { err, ok, type Result } from '@shared/result';

import { isLockedByOther, readFailure, withStorageCode, type AppDbOpenError } from './AppDbOpenError';
import { prepareAppDbFile } from './appDbFile';

/** Nombre del archivo de bloqueo dentro de la carpeta de datos. */
export const INSTANCE_LOCK_FILE = 'dbmigrator.lock';
// La carpeta de datos es solo del dueño (§10.7), igual que la de logs.
const DATA_DIR_MODE = 0o700;

/**
 * Por qué no se tomó el bloqueo. `held`: otro proceso lo tiene. El resto sale de preparar la carpeta y el archivo
 * (`unsafe_path`, `read_only`, `open_failed`, `not_a_database`, `corrupt`).
 */
export type InstanceLockError = { readonly code: 'held' } | AppDbOpenError;

/** Bloqueo tomado de la carpeta de datos. Solo lo crea `InstanceLock.acquire`. */
export class InstanceLock {
  #connection: Database | undefined;

  /**
   * Guarda la conexión que tiene la transacción exclusiva. Privado: solo `acquire` crea un bloqueo, así una función que
   * pide un `InstanceLock` sabe que la carpeta estuvo tomada (L-017).
   *
   * @param connection - Conexión con `BEGIN EXCLUSIVE` abierto sobre el archivo de bloqueo.
   */
  private constructor(connection: Database) {
    this.#connection = connection;
  }

  /**
   * Crea la carpeta de datos si falta y toma el bloqueo, sin esperar: si otro proceso lo tiene, falla enseguida.
   *
   * Errores: `held` si otro proceso tiene el bloqueo; `open_failed`, `read_only` u otros de `AppDbOpenError` si no se
   * puede preparar la carpeta o el archivo.
   *
   * Efectos: crea la carpeta si falta (solo del dueño) y abre una conexión sobre `dbmigrator.lock`. No toca la App DB.
   * Porqué: la transacción exclusiva la suelta el SO aunque el proceso muera, así que no queda un bloqueo viejo que
   * haya que adivinar por PID.
   *
   * @param dir - Carpeta de datos del usuario que eligió el shell.
   * @returns El bloqueo, o el error. Con error no queda ninguna conexión abierta.
   */
  static acquire(dir: string): Result<InstanceLock, InstanceLockError> {
    try {
      mkdirSync(dir, { recursive: true, mode: DATA_DIR_MODE });
    } catch (error) {
      return err({ code: 'open_failed', ...withStorageCode(error) });
    }
    const path = join(dir, INSTANCE_LOCK_FILE);
    const prepared = prepareAppDbFile(path);
    if (!prepared.ok) return prepared;
    let connection: Database;
    try {
      connection = new Sqlite(path, { fileMustExist: true, timeout: 0 });
    } catch (error) {
      return err(readFailure(error));
    }
    return InstanceLock.#hold(connection);
  }

  /**
   * Toma la transacción exclusiva y la deja abierta. `journal_mode = MEMORY` evita el archivo `-journal` junto al
   * bloqueo. Con otro proceso dueño, hasta el primer PRAGMA falla con `SQLITE_BUSY`.
   *
   * @param connection - Conexión recién abierta sobre el archivo de bloqueo; se cierra si falla.
   * @returns El bloqueo, `held` u otro error de lectura.
   */
  static #hold(connection: Database): Result<InstanceLock, InstanceLockError> {
    try {
      connection.pragma('journal_mode = MEMORY');
      connection.pragma('locking_mode = EXCLUSIVE');
      connection.exec('BEGIN EXCLUSIVE');
      return ok(new InstanceLock(connection));
    } catch (error) {
      connection.close();
      return isLockedByOther(error) ? err({ code: 'held' }) : err(readFailure(error));
    }
  }

  /**
   * Dice si el bloqueo sigue tomado.
   *
   * @returns `true` mientras no se llamó a `release`.
   */
  get held(): boolean {
    return this.#connection !== undefined;
  }

  /**
   * Suelta el bloqueo. Idempotente: la segunda llamada no hace nada.
   *
   * @returns `undefined`.
   */
  release(): void {
    const connection = this.#connection;
    this.#connection = undefined;
    // Cerrar deshace la transacción abierta y suelta el bloqueo del archivo.
    connection?.close();
  }
}

/**
 * Ata el bloqueo de la instancia a la App DB misma: pasa la conexión de `core` a `locking_mode = EXCLUSIVE` y escribe
 * una transacción vacía, con lo que SQLite toma el bloqueo exclusivo del archivo y no lo suelta hasta cerrar la
 * conexión. Desde ahí ninguna otra conexión, ni de solo lectura, abre esa base, aunque alguien borre o reemplace
 * `dbmigrator.lock`: el otro `core` falla con `SQLITE_BUSY` y el arranque lo informa como «ya está abierta».
 *
 * Contrato: se llama después de `openAppDb` (la inspección de solo lectura y la copia ya terminaron) y antes de barrer
 * los temporales, así el barrido corre con la base tomada. La misma conexión sigue leyendo, escribiendo y copiando con
 * `VACUUM INTO`; WAL sigue activo. Pide el `InstanceLock` para que no se use sin la carpeta tomada (L-017).
 *
 * Complejidad: O(1) tiempo y memoria.
 *
 * @param lock - Bloqueo de la carpeta, tomado.
 * @param db - Conexión de escritura de la App DB, sin transacción abierta.
 * @returns `ok`; `held` si otra conexión tiene la base; `open_failed` si `lock` ya se soltó; u otro error de lectura.
 */
export function holdAppDb(lock: InstanceLock, db: Database): Result<void, InstanceLockError> {
  if (!lock.held) return err({ code: 'open_failed' });
  try {
    db.pragma('locking_mode = EXCLUSIVE');
    // En modo exclusivo, la primera escritura toma el bloqueo exclusivo del archivo y lo deja tomado.
    db.exec('BEGIN IMMEDIATE');
    db.exec('COMMIT');
    return ok(undefined);
  } catch (error) {
    if (db.inTransaction) db.exec('ROLLBACK');
    return isLockedByOther(error) ? err({ code: 'held' }) : err(readFailure(error));
  }
}
