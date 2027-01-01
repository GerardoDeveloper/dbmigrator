// Migraciones de esquema de la App DB (001 T042, §14, §26.1 paso 4, §26.3): solo hacia adelante y numeradas 1, 2, 3…
// sin huecos. Este módulo es el dueño del mecanismo; cada feature aporta sus migraciones (001 `settings` y `drafts`,
// 003 T004 `profiles`, `secrets` y `vault_meta`, 006 T011 `preset`) y el composition root las concatena en orden.
import { err, ok, type Result } from '@shared/result';

/** Valor que se puede ligar a un parámetro `?` de una sentencia de migración. */
export type MigrationParam = string | number | bigint | Buffer | null;

/**
 * Sentencia preparada por una migración. Solo vale mientras corre su `up`; después, toda llamada lanza. Tiene `get`
 * además de `run` porque una migración puede tener que leer y escribir fila por fila (por ejemplo, convertir un valor
 * que SQL no sabe convertir).
 */
export interface MigrationStatement {
  /**
   * Ejecuta la sentencia con los parámetros dados.
   *
   * @param params - Valores para los `?`, en orden.
   * @returns `undefined`.
   * @throws {Error} Si la capacidad ya no sirve o SQLite rechaza la sentencia; la migración falla entera.
   */
  run(...params: readonly MigrationParam[]): undefined;
  /**
   * Ejecuta la sentencia y devuelve la primera fila como objeto columna → valor, o `undefined` si no hay.
   *
   * @param params - Valores para los `?`, en orden.
   * @returns La fila, o `undefined`; es `unknown` y la migración la valida antes de usarla.
   * @throws {Error} Si la capacidad ya no sirve o SQLite rechaza la sentencia (también si no devuelve filas).
   */
  get(...params: readonly MigrationParam[]): unknown;
}

/**
 * Capacidad que recibe una migración: ejecutar **una** sentencia por llamada dentro de la transacción del mecanismo.
 * No es la conexión: solo admite una lista cerrada (DDL, DML, consultas y `REINDEX`), y rechaza el control de
 * transacción, `ATTACH`, todo PRAGMA, varias sentencias en un texto y todo uso después de que `up` volvió. El esquema
 * se lee en `sqlite_schema`.
 *
 * Las claves foráneas están apagadas mientras corre `up` (el procedimiento de SQLite para reconstruir una tabla):
 * el mecanismo corre `PRAGMA foreign_key_check` antes del `COMMIT` y falla la migración si quedan filas huérfanas.
 * La tabla `schema_version` es del mecanismo: si `up` la deja sin exactamente una fila, la migración falla.
 */
export interface MigrationConnection {
  /**
   * Prepara y ejecuta una sola sentencia sin parámetros.
   *
   * @param sql - Texto de una sola sentencia.
   * @returns `undefined`.
   * @throws {Error} Si el texto tiene varias sentencias, está fuera de la lista cerrada o SQLite la rechaza.
   */
  exec(sql: string): undefined;
  /**
   * Prepara una sola sentencia para ejecutarla con parámetros.
   *
   * @param sql - Texto de una sola sentencia.
   * @returns La sentencia, lista para `run` o `get`.
   * @throws {Error} Si el texto tiene varias sentencias o está fuera de la lista cerrada.
   */
  prepare(sql: string): MigrationStatement;
}

/**
 * Una migración de esquema. `up` es sincrónica: el retorno `undefined` (no `void`, que admite cualquier función)
 * rechaza en compilación una función `async` o que devuelve un valor, y la ejecución también lo rechaza. Corre
 * entera dentro de la transacción que abre el mecanismo. Lanzar, devolver algo o que falle cualquiera de sus
 * sentencias (aunque `up` capture el error) aborta la migración y la deshace.
 */
export interface AppDbMigration {
  /** Versión de esquema que deja la migración; la primera es 1. */
  readonly version: number;
  /** Nombre corto en inglés, para diagnóstico. */
  readonly name: string;
  readonly up: (connection: MigrationConnection) => undefined;
}

/** Lista de migraciones inválida: `index` es la posición de la primera que rompe la secuencia 1, 2, 3… */
export interface InvalidMigrationsError {
  readonly code: 'invalid_migrations';
  readonly index: number;
}

/**
 * Comprueba que la lista sea 1, 2, 3… sin huecos, repetidos ni desorden, y devuelve la última versión.
 *
 * Complejidad: O(m) en tiempo y O(1) en memoria; m = cantidad de migraciones.
 *
 * @param migrations - Lista ordenada que arma el composition root.
 * @returns La versión máxima que soporta la app (0 con la lista vacía), o `invalid_migrations`.
 */
export function latestVersion(migrations: readonly AppDbMigration[]): Result<number, InvalidMigrationsError> {
  for (const [index, migration] of migrations.entries()) {
    // Una versión con huecos dejaría bases en una versión que ninguna app sabe continuar.
    if (migration.version !== index + 1) return err({ code: 'invalid_migrations', index });
  }
  return ok(migrations.length);
}
