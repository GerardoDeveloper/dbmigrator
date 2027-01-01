// Migraciones de esquema de la App DB (001 T042, §14, §26.1 paso 4, §26.3): solo hacia adelante y numeradas 1, 2, 3…
// sin huecos. Este módulo es el dueño del mecanismo; cada feature aporta sus migraciones (001 `settings` y `drafts`,
// 003 T004 `profiles`, `secrets` y `vault_meta`, 006 T011 `preset`) y el composition root las concatena en orden.
import type { Database } from 'better-sqlite3';

import { err, ok, type Result } from '@shared/result';

/** Lo que una migración puede usar de la conexión: ejecutar SQL y preparar sentencias, nunca abrir ni cerrar. */
export type MigrationConnection = Pick<Database, 'exec' | 'prepare'>;

/**
 * Una migración de esquema. `up` corre dentro de la transacción que abre el mecanismo: no debe hacer `BEGIN`,
 * `COMMIT` ni `ROLLBACK` (si la transacción ya no está abierta al volver, la migración falla). Lanzar aborta la
 * migración y la deshace.
 */
export interface AppDbMigration {
  /** Versión de esquema que deja la migración; la primera es 1. */
  readonly version: number;
  /** Nombre corto en inglés, para diagnóstico. */
  readonly name: string;
  readonly up: (connection: MigrationConnection) => void;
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
