// Ajustes de conexión que el mecanismo de migraciones de la App DB cambia o deja cambiar, y restaura al terminar
// (001 T042, §14 `foreign_keys=ON`, §26.1 paso 4). Las claves foráneas se apagan durante la migración, como pide el
// procedimiento de SQLite para reconstruir una tabla referenciada, y `max_page_count` es el único ajuste que la lista
// cerrada de `migrationStatement` deja fijar a una migración. Ninguno de los dos lo deshace un ROLLBACK: por eso se
// restauran aparte y se comprueban al releerlos.
import type { Database } from 'better-sqlite3';
import { z } from 'zod';

import { err, ok, type Result } from '@shared/result';

/** Lo que había en la conexión antes de la migración y hay que volver a poner. */
export interface SavedConnection {
  readonly maxPageCount: number;
}

const PAGE_LIMIT = z.int().positive();
const FOREIGN_KEYS_ON = 1;

/**
 * Guarda `max_page_count` y apaga las claves foráneas. Tiene que correr sin transacción abierta: adentro de una, SQLite
 * ignora `PRAGMA foreign_keys`.
 *
 * @param db - Conexión de escritura.
 * @returns Lo guardado, o el error de SQLite (`undefined` si el valor leído no es un entero positivo). Si falla, las
 * claves foráneas no se llegaron a apagar: el último paso es apagarlas.
 */
export function suspendForeignKeys(db: Database): Result<SavedConnection, unknown> {
  try {
    const maxPageCount = PAGE_LIMIT.safeParse(db.pragma('max_page_count', { simple: true }));
    if (!maxPageCount.success) return err(undefined);
    db.pragma('foreign_keys = OFF');
    return ok({ maxPageCount: maxPageCount.data });
  } catch (error) {
    return err(error);
  }
}

/**
 * Vuelve a encender las claves foráneas y a poner `max_page_count`, y lo comprueba releyendo los dos valores.
 *
 * @param db - Conexión de escritura, sin transacción abierta.
 * @param saved - Lo que devolvió `suspendForeignKeys`.
 * @returns `true` solo si la conexión quedó con `foreign_keys=ON` y el `max_page_count` guardado; `false` si SQLite
 * no los aceptó (por ejemplo, la migración hizo crecer la base más allá del tope original) o lanzó. Con `false`,
 * quien llama no entrega la conexión.
 */
export function restoreConnection(db: Database, saved: SavedConnection): boolean {
  try {
    db.pragma('foreign_keys = ON');
    db.pragma(`max_page_count = ${String(saved.maxPageCount)}`);
    const foreignKeys: unknown = db.pragma('foreign_keys', { simple: true });
    const maxPageCount: unknown = db.pragma('max_page_count', { simple: true });
    return foreignKeys === FOREIGN_KEYS_ON && maxPageCount === saved.maxPageCount;
  } catch {
    // Un PRAGMA que lanza deja la conexión en un estado que no se puede comprobar: se informa como no restaurada.
    return false;
  }
}
