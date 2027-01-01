// Capacidad que recibe una migración de la App DB (001 T042, §26.1 paso 4: «cada una en transacción»). En lugar de la
// conexión, `up` recibe un objeto que solo ejecuta una sentencia por llamada, la clasifica con el propio SQLite
// (`sqlite3_stmt_readonly` y si devuelve filas) y deja de servir apenas `up` vuelve. Patrón: Proxy de protección,
// porque la migración es código de otra feature y no debe poder cerrar, reabrir ni escapar de la transacción.
import type { Database, Statement } from 'better-sqlite3';

import type { MigrationConnection, MigrationParam, MigrationStatement } from './AppDbMigration';
import { isAllowedMigrationStatement } from './migrationStatement';

/** Lo que lanza la capacidad cuando la migración rompe el contrato. No tiene `code`: no es un error del almacén. */
class MigrationContractError extends Error {
  override readonly name = 'MigrationContractError';
}

/** Primera falla registrada durante `up`. */
export interface MigrationFailure {
  readonly error: unknown;
}

/**
 * Sesión de una migración sobre una conexión con la transacción ya abierta por el mecanismo. Registra la primera falla
 * de cualquier sentencia, aunque `up` la capture, y a partir de ahí toda llamada lanza. Después de `close()` tampoco
 * sirve.
 *
 * Invariante: la migración nunca controla la transacción ni cambia la conexión. Solo se compila lo que está en la
 * lista cerrada de `isAllowedMigrationStatement` (DDL, DML, consultas, `REINDEX` y PRAGMA de consulta); el control de
 * transacción, `ATTACH` y los demás PRAGMA fallan antes de compilarse. Por qué: si una migración cerrara su propia
 * transacción o cambiara un ajuste que el ROLLBACK no deshace, el mecanismo no podría saber en qué estado quedó la
 * base ni la conexión.
 */
export class MigrationSession {
  readonly connection: MigrationConnection;
  readonly #db: Database;
  #open = true;
  #failure: MigrationFailure | undefined;

  /**
   * Prepara la capacidad sobre `db`, sin tocar la transacción.
   *
   * @param db - Conexión con la transacción del mecanismo abierta.
   */
  constructor(db: Database) {
    this.#db = db;
    this.connection = {
      /**
       * Prepara y ejecuta una sola sentencia dentro de la transacción.
       *
       * @param sql - Texto de la sentencia, sin parámetros.
       * @returns `undefined`.
       * @throws {Error} Si la sesión ya no sirve, el texto tiene varias sentencias o es control de transacción.
       */
      exec: (sql) => {
        this.#guard(() => this.#prepare(sql).run());
        return undefined;
      },
      /**
       * Prepara una sola sentencia para ejecutarla con parámetros.
       *
       * @param sql - Texto de una sola sentencia.
       * @returns La sentencia, protegida por la misma guarda que `exec`.
       * @throws {Error} Si la sesión ya no sirve, el texto tiene varias sentencias o es control de transacción.
       */
      prepare: (sql) =>
        this.#wrap(
          this.#guard(() => this.#prepare(sql)),
          false,
        ),
    };
  }

  /**
   * Primera falla que vio la sesión, aunque `up` la haya capturado.
   *
   * @returns La falla registrada, o `undefined` si `up` corrió sin fallas.
   */
  get failure(): MigrationFailure | undefined {
    return this.#failure;
  }

  /**
   * Revoca la capacidad cuando `up` vuelve. Lo que la migración haya guardado (una sentencia o la propia capacidad)
   * deja de servir, así nada escribe después del `COMMIT`.
   *
   * @returns `undefined`.
   */
  close(): void {
    this.#open = false;
  }

  /**
   * Corre `action` solo si la sesión sigue abierta, sin fallas y dentro de la transacción; registra lo que lance.
   *
   * @param action - Llamada a better-sqlite3.
   * @returns Lo que devuelve `action`.
   * @throws {Error} Un `MigrationContractError` si la sesión ya no sirve, o lo que lanzó `action` (queda registrado).
   */
  #guard<T>(action: () => T): T {
    // Si SQLite deshizo la transacción por su cuenta (SQLITE_FULL, SQLITE_IOERR), seguir correría en autocommit.
    if (!this.#open || this.#failure !== undefined || !this.#db.inTransaction) {
      throw this.#record(new MigrationContractError('migration capability used outside its transaction'));
    }
    try {
      return action();
    } catch (error) {
      throw this.#record(error);
    }
  }

  /**
   * Guarda la primera falla.
   *
   * @param error - Lo lanzado.
   * @returns El mismo valor, para relanzarlo.
   */
  #record(error: unknown): unknown {
    this.#failure ??= { error };
    return error;
  }

  /**
   * Prepara una sola sentencia si está en la lista cerrada; la decisión se toma antes de compilar, porque SQLite aplica
   * algunos PRAGMA al compilarlos.
   *
   * @param sql - Texto de la sentencia.
   * @returns La sentencia.
   * @throws {Error} Un `MigrationContractError` si la sentencia no está en la lista, o el error de better-sqlite3 si el
   * texto tiene varias sentencias o no compila.
   */
  #prepare(sql: string): Statement {
    if (!isAllowedMigrationStatement(sql)) {
      throw new MigrationContractError('statement is not allowed in a migration');
    }
    return this.#db.prepare(sql);
  }

  /**
   * Envuelve una sentencia para que pase por la misma guarda que `exec`.
   *
   * @param statement - Sentencia preparada por la sesión.
   * @param plucked - Si entrega solo la primera columna; se fija en cada llamada, así dos envolturas no se pisan.
   * @returns La sentencia protegida.
   */
  #wrap(statement: Statement, plucked: boolean): MigrationStatement {
    return {
      /**
       * Ejecuta la sentencia con los parámetros dados; una falla queda registrada en la sesión.
       *
       * @param params - Valores para los `?`, en orden.
       * @returns `undefined`.
       * @throws {Error} Si la sesión ya no sirve o SQLite rechaza la ejecución.
       */
      run: (...params: readonly MigrationParam[]) => {
        this.#guard(() => statement.run(...params));
        return undefined;
      },
      // `pluck` lanza sobre una sentencia que no devuelve filas, igual que `get`: la falla queda registrada.
      /**
       * Ejecuta la sentencia y devuelve la primera fila, o solo su primera columna si la envoltura es `pluck`.
       *
       * @param params - Valores para los `?`, en orden.
       * @returns La fila o el valor, o `undefined` si no hay filas.
       * @throws {Error} Si la sesión ya no sirve o SQLite rechaza la ejecución.
       */
      get: (...params: readonly MigrationParam[]): unknown =>
        this.#guard(() => statement.pluck(plucked).get(...params)),
      /**
       * Devuelve la misma sentencia, pero `get` entrega solo la primera columna de cada fila.
       *
       * @returns Una sentencia protegida que entrega la primera columna.
       */
      pluck: () => this.#wrap(statement, true),
    };
  }
}
