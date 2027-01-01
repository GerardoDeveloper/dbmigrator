// App DB tomada en exclusiva (001 T041 y T043, §26.1 paso 1, historia 6 escenario 1). La instancia única la garantiza
// el shell (012 FR-004); esto es la defensa de `core` si el shell falla: con la App DB tomada, ningún otro proceso la
// abre, ni de solo lectura. Es el único bloqueo de `core`, y lo suelta el SO cuando el proceso muere (un `kill -9` no
// deja un bloqueo viejo que haya que adivinar por PID). Patrón: Adapter, porque deja a better-sqlite3 detrás de una
// función con `Result` y códigos cerrados.
import type { Database } from 'better-sqlite3';

import { err, ok, type Result } from '@shared/result';

import { isLockedByOther, readFailure, type AppDbOpenError } from './AppDbOpenError';

/** Por qué no se tomó la App DB. `held`: otra conexión la tiene. El resto, lo que dijo SQLite al intentarlo. */
export type HoldAppDbError = { readonly code: 'held' } | AppDbOpenError;

/** App DB tomada en exclusiva. Solo la crea `holdAppDb`. */
export class HeldAppDb {
  readonly #connection: Database;

  /**
   * Guarda la conexión que tiene el bloqueo. Privado: solo `holdAppDb` crea una, así una función que pide una
   * `HeldAppDb` sabe que la base estuvo tomada (L-017).
   *
   * @param connection - Conexión de escritura de la App DB en `locking_mode = EXCLUSIVE`, con el bloqueo tomado.
   */
  private constructor(connection: Database) {
    this.#connection = connection;
  }

  /**
   * Toma la App DB en exclusiva; ver `holdAppDb`, que es la entrada pública. Vive en la clase porque es lo único que
   * llega al constructor privado: una `HeldAppDb` existe solo si el bloqueo se tomó.
   *
   * @param db - Conexión de escritura de la App DB, sin transacción abierta.
   * @returns La App DB tomada, o el error.
   */
  static hold(db: Database): Result<HeldAppDb, HoldAppDbError> {
    try {
      db.pragma('locking_mode = EXCLUSIVE');
      // En modo exclusivo, la primera escritura toma el bloqueo exclusivo del archivo y lo deja tomado.
      db.exec('BEGIN IMMEDIATE');
      db.exec('COMMIT');
      return ok(new HeldAppDb(db));
    } catch (error) {
      rollBackQuietly(db);
      return isLockedByOther(error) ? err({ code: 'held' }) : err(readFailure(error));
    }
  }

  /**
   * Dice si la base sigue tomada: el bloqueo dura lo que dura la conexión.
   *
   * @returns `true` mientras la conexión siga abierta.
   */
  get held(): boolean {
    return this.#connection.open;
  }

  /**
   * Ruta de la App DB tomada, tal como se abrió. Quien barre su carpeta la toma de acá, así no puede barrer otra
   * carpeta que la de la base que tiene tomada.
   *
   * @returns La ruta del archivo de la conexión.
   */
  get path(): string {
    return this.#connection.name;
  }
}

/**
 * Toma la App DB en exclusiva: pasa la conexión de `core` a `locking_mode = EXCLUSIVE` y escribe una transacción vacía,
 * con lo que SQLite toma el bloqueo exclusivo del archivo y no lo suelta hasta cerrar la conexión. Desde ahí ninguna
 * otra conexión, ni de solo lectura, abre esa base: el otro `core` falla con `SQLITE_BUSY`.
 *
 * Contrato: se llama después de `openAppDb` (la inspección de solo lectura, la copia y las migraciones ya terminaron) y
 * antes de barrer los temporales, que piden la `HeldAppDb`. La misma conexión sigue leyendo, escribiendo y copiando con
 * `VACUUM INTO`; WAL sigue activo. No espera: si otra conexión tiene el archivo, falla enseguida con `held`, y quien
 * llama decide si cierra y vuelve a intentar (dos `core` que llegan juntos pueden fallar los dos a la vez).
 *
 * Errores: `held` si otra conexión tiene la base; otro de `AppDbOpenError` si SQLite falla por otra causa. Con error no
 * queda ninguna transacción abierta; la conexión sigue abierta y la cierra quien llama.
 *
 * Complejidad: O(1) tiempo y memoria.
 *
 * @param db - Conexión de escritura de la App DB, sin transacción abierta.
 * @returns La App DB tomada, o el error.
 */
export function holdAppDb(db: Database): Result<HeldAppDb, HoldAppDbError> {
  return HeldAppDb.hold(db);
}

/**
 * Deshace la transacción que haya quedado abierta, sin lanzar: el error que importa es el que ya devuelve quien llama.
 *
 * @param db - Conexión que falló al tomar el bloqueo.
 * @returns `undefined`.
 */
function rollBackQuietly(db: Database): void {
  try {
    if (db.inTransaction) db.exec('ROLLBACK');
  } catch {
    // Si el `ROLLBACK` falla, la transacción la deshace SQLite al cerrar la conexión, que es lo que hace quien llama.
  }
}
