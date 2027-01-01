// Ajuste de conexión que el mecanismo de migraciones de la App DB cambia y restaura al terminar (001 T042, §14
// `foreign_keys=ON`, §26.1 paso 4). Las claves foráneas se apagan durante la migración, como pide el procedimiento de
// SQLite para reconstruir una tabla referenciada. Un ROLLBACK no lo deshace: por eso se restaura aparte y se comprueba
// al releerlo. Una migración no puede cambiar ningún otro ajuste: `migrationStatement` rechaza todo PRAGMA.
import type { Database } from 'better-sqlite3';

import { err, ok, type Result } from '@shared/result';

const FOREIGN_KEYS_ON = 1;

/**
 * Apaga las claves foráneas. Tiene que correr sin transacción abierta: adentro de una, SQLite ignora
 * `PRAGMA foreign_keys`.
 *
 * @param db - Conexión de escritura.
 * @returns `ok`, o el error de SQLite; si falla, las claves foráneas siguen como estaban.
 */
export function suspendForeignKeys(db: Database): Result<void, unknown> {
  try {
    db.pragma('foreign_keys = OFF');
    return ok(undefined);
  } catch (error) {
    return err(error);
  }
}

/**
 * Vuelve a encender las claves foráneas y lo comprueba releyendo el valor.
 *
 * @param db - Conexión de escritura, sin transacción abierta.
 * @returns `true` solo si la conexión quedó con `foreign_keys=ON`; `false` si SQLite no lo aplicó (por ejemplo, con
 * una transacción abierta) o lanzó. Con `false`, quien llama no entrega la conexión.
 */
export function restoreConnection(db: Database): boolean {
  try {
    db.pragma('foreign_keys = ON');
    return db.pragma('foreign_keys', { simple: true }) === FOREIGN_KEYS_ON;
  } catch {
    // Un PRAGMA que lanza deja la conexión en un estado que no se puede comprobar: se informa como no restaurada.
    return false;
  }
}
