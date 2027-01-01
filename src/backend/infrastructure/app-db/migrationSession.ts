// Capacidad que recibe una migración de la App DB (001 T042, §26.1 paso 4: «cada una en transacción»). En lugar de la
// conexión, `up` recibe un objeto que solo ejecuta una sentencia por llamada, la clasifica con el propio SQLite
// (`sqlite3_stmt_readonly` y si devuelve filas) y deja de servir apenas `up` vuelve. Patrón: Proxy de protección,
// porque la migración es código de otra feature y no debe poder cerrar, reabrir ni escapar de la transacción.
import type { Database, Statement } from 'better-sqlite3';

import type { MigrationConnection, MigrationParam, MigrationStatement } from './AppDbMigration';

/** Lo que lanza la capacidad cuando la migración rompe el contrato. No tiene `code`: no es un error del almacén. */
class MigrationContractError extends Error {
  override readonly name = 'MigrationContractError';
}

/** Primera falla registrada durante `up`. */
export interface MigrationFailure {
  readonly error: unknown;
}

/**
 * Sesión de una migración sobre una conexión con la transacción ya abierta. Registra la primera falla de cualquier
 * sentencia aunque `up` la capture, y a partir de ahí, o después de {@link MigrationSession.close}, toda llamada lanza.
 */
export class MigrationSession {
  readonly connection: MigrationConnection;
  readonly #db: Database;
  #open = true;
  #failure: MigrationFailure | undefined;

  /** @param db - Conexión con la transacción del mecanismo abierta. */
  constructor(db: Database) {
    this.#db = db;
    this.connection = {
      exec: (sql) => {
        this.#guard(() => this.#prepare(sql).run());
        return undefined;
      },
      prepare: (sql) => this.#wrap(this.#guard(() => this.#prepare(sql)), false),
    };
  }

  /** La primera falla que vio la sesión, o `undefined`. */
  get failure(): MigrationFailure | undefined {
    return this.#failure;
  }

  /** Revoca la capacidad: lo que la migración haya guardado (incluida una sentencia) deja de servir. */
  close(): void {
    this.#open = false;
  }

  /**
   * Corre `action` solo si la sesión sigue abierta, sin fallas y dentro de la transacción; registra lo que lance.
   *
   * @param action - Llamada a better-sqlite3.
   * @returns Lo que devuelve `action`.
   * @throws Un `MigrationContractError` si la sesión ya no sirve, o lo que lanzó `action` (queda registrado).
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
   * Prepara una sola sentencia y rechaza el control de transacción.
   *
   * @param sql - Texto de la sentencia.
   * @returns La sentencia.
   * @throws Si el texto tiene varias sentencias (better-sqlite3 lo rechaza) o es `COMMIT`, `ROLLBACK`, `END`,
   * `SAVEPOINT`, `RELEASE` o un PRAGMA sin filas: SQLite los marca de solo lectura y sin filas. `BEGIN` y `VACUUM`
   * fallan solos dentro de una transacción.
   */
  #prepare(sql: string): Statement {
    const statement = this.#db.prepare(sql);
    if (statement.readonly && !statement.reader) {
      throw new MigrationContractError('transaction control is not allowed in a migration');
    }
    return statement;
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
      run: (...params: readonly MigrationParam[]) => {
        this.#guard(() => statement.run(...params));
        return undefined;
      },
      // `pluck` lanza sobre una sentencia que no devuelve filas, igual que `get`: la falla queda registrada.
      get: (...params: readonly MigrationParam[]): unknown => this.#guard(() => statement.pluck(plucked).get(...params)),
      pluck: () => this.#wrap(statement, true),
    };
  }
}
