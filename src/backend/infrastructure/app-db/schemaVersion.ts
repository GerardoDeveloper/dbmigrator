// Versión de esquema de la App DB (001 T042, §14 `schema_version`, §26.3). Este módulo es el único que lee y escribe
// la tabla: una sola fila con un entero no negativo. La fila se valida con Zod al leer, como todo lo que sale de la base.
import type { Database } from 'better-sqlite3';
import { z } from 'zod';

import { err, ok, type Result } from '@shared/result';

import { readFailure, storageCodeOf, type AppDbOpenError } from './AppDbOpenError';

/** Estado de una base: vacía (recién creada) o con su versión de esquema. */
export type SchemaState = { readonly kind: 'empty' } | { readonly kind: 'versioned'; readonly version: number };

const OBJECT_COUNT = z.object({ objects: z.int().nonnegative(), versionTables: z.int().nonnegative() });
const VERSION_ROW = z.object({ version: z.int().nonnegative() });
// Se piden dos filas para distinguir «una» de «varias» sin leer la tabla entera.
const VERSION_PROBE_LIMIT = 2;

/**
 * Lee el estado de la base sin escribir nada.
 *
 * Complejidad: O(t) en tiempo y O(1) en memoria; t = objetos del esquema (tablas, índices…).
 *
 * @param db - Conexión abierta, de lectura o de escritura.
 * @returns `empty` si la base no tiene ningún objeto, `versioned` con la versión, o `unrecognized_database`,
 * `not_a_database`, `corrupt` u `open_failed` (SQLite recién lee el archivo en la primera consulta).
 */
export function readSchemaState(db: Database): Result<SchemaState, AppDbOpenError> {
  try {
    const counts = OBJECT_COUNT.safeParse(
      db
        .prepare(
          "SELECT count(*) AS objects, count(CASE WHEN type = 'table' AND name = 'schema_version' THEN 1 END) " +
            'AS versionTables FROM sqlite_schema',
        )
        .get(),
    );
    if (!counts.success) return err({ code: 'unrecognized_database' });
    if (counts.data.objects === 0) return ok({ kind: 'empty' });
    return counts.data.versionTables === 1 ? readVersionRow(db) : err({ code: 'unrecognized_database' });
  } catch (error) {
    return err(readFailure(error));
  }
}

/**
 * Lee la única fila de `schema_version`.
 *
 * @param db - Conexión abierta sobre una base que tiene la tabla.
 * @returns La versión, o `unrecognized_database` si no hay exactamente una fila con un entero no negativo o si la
 * tabla no tiene la columna `version`.
 * @throws El error de SQLite si la lectura falla por otra causa (lo traduce quien llama).
 */
function readVersionRow(db: Database): Result<SchemaState, AppDbOpenError> {
  let rows: unknown[];
  try {
    // Acotado a dos filas: alcanza para distinguir «una» de «varias».
    rows = db.prepare('SELECT version FROM schema_version LIMIT ?').all(VERSION_PROBE_LIMIT);
  } catch (error) {
    // SQLITE_ERROR es un error de SQL (la tabla no tiene la columna): la tabla no es la de una App DB.
    if (storageCodeOf(error) === 'SQLITE_ERROR') return err({ code: 'unrecognized_database' });
    throw error;
  }
  const row = rows.length === 1 ? VERSION_ROW.safeParse(rows[0]) : undefined;
  return row?.success === true
    ? ok({ kind: 'versioned', version: row.data.version })
    : err({ code: 'unrecognized_database' });
}

/**
 * Crea `schema_version` en versión 0. Corre dentro de la transacción de la primera migración, así una base nueva
 * queda vacía si esa migración falla.
 *
 * @param db - Conexión con una transacción abierta sobre una base vacía.
 * @throws El error de SQLite si falla.
 */
export function createSchemaVersion(db: Database): void {
  db.exec('CREATE TABLE schema_version (version INTEGER NOT NULL); INSERT INTO schema_version (version) VALUES (0);');
}

/**
 * Fija la versión de esquema.
 *
 * @param db - Conexión con una transacción abierta.
 * @param version - Versión que deja la migración recién aplicada.
 * @throws El error de SQLite si falla.
 */
export function writeSchemaVersion(db: Database, version: number): void {
  db.prepare('UPDATE schema_version SET version = ?').run(version);
}
