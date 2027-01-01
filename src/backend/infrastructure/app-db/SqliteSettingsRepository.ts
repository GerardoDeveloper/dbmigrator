// Repository de la configuración guardada sobre la tabla `settings` de la App DB (001 T042, §14). Patrón: Repository
// (Art. XVIII 1.9.0), porque la App DB es un almacén propio; las sentencias se preparan una vez por instancia.
import type { Database, Statement } from 'better-sqlite3';
import { z } from 'zod';

import type { Clock } from '@application/ports/Clock';
import type { SettingEntry, SettingsRepository } from '@application/ports/SettingsRepository';
import type { StorageError } from '@application/ports/StorageError';
import { err, ok, type Result } from '@shared/result';

import { isStorableText, STORED_TIMESTAMP, storageFailure, storedNow } from './storedRows';

/** Largo máximo de una clave de configuración, en caracteres UTF-16. */
export const MAX_SETTING_KEY_LENGTH = 200;

const SETTING_KEY = z.string().min(1).max(MAX_SETTING_KEY_LENGTH);
const SETTING_ROW = z.object({ key: z.string(), value: z.string(), updated_at: STORED_TIMESTAMP });

/**
 * Configuración sobre better-sqlite3. Requiere la tabla `settings` (migración 1 de FOUNDATION_MIGRATIONS).
 */
export class SqliteSettingsRepository implements SettingsRepository {
  readonly #clock: Clock;
  readonly #select: Statement<[string]>;
  readonly #upsert: Statement<[string, string, string]>;

  /**
   * Prepara las sentencias una sola vez, para que `get` y `set` no vuelvan a compilar SQL.
   *
   * @param db - Conexión abierta por openAppDb, ya migrada.
   * @param clock - Reloj para `updated_at`.
   * @throws {Error} El error de SQLite si la tabla no existe (la base no se migró: error de programación).
   */
  constructor(db: Database, clock: Clock) {
    this.#clock = clock;
    this.#select = db.prepare('SELECT key, value, updated_at FROM settings WHERE key = ?');
    this.#upsert = db.prepare(
      'INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ' +
        'ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
    );
  }

  /**
   * Lee una clave y valida la fila con Zod.
   *
   * Complejidad: O(log n); n = claves guardadas (búsqueda por clave primaria).
   *
   * @param key - Clave a leer.
   * @returns La entrada válida, la marca `invalid_row` si la fila no tiene la forma esperada, `undefined` si no
   * existe (o si la clave no es texto bien formado, que nunca se acepta al escribir), o `storage_failed`.
   */
  get(key: string): Result<SettingEntry | undefined, StorageError> {
    // Una clave con sustitutos sueltos llegaría cambiada a SQLite y podría leer otra; ninguna se guardó así.
    if (!isStorableText(key)) return ok(undefined);
    let row: unknown;
    try {
      row = this.#select.get(key);
    } catch (error) {
      return storageFailure(error);
    }
    if (row === undefined) return ok(undefined);
    const parsed = SETTING_ROW.safeParse(row);
    if (!parsed.success) return ok({ status: 'damaged', key, reason: 'invalid_row' });
    return ok({ status: 'valid', key, value: parsed.data.value, updatedAt: parsed.data.updated_at });
  }

  /**
   * Crea o reemplaza una clave con la hora del reloj inyectado. Es un upsert: una sola sentencia, sin una lectura previa
   * que otra escritura pudiera pisar.
   *
   * Invariante: lo que no se leería igual no se guarda. SQLite convierte cada sustituto UTF-16 suelto en U+FFFD, así que
   * la clave o el valor con sustitutos sueltos se rechazan en lugar de guardarse cambiados.
   *
   * Complejidad: O(log n) tiempo y O(1) memoria; n = claves guardadas.
   *
   * @param key - Clave, de 1 a `MAX_SETTING_KEY_LENGTH` caracteres.
   * @param value - Valor de texto.
   * @returns `ok`; `invalid_data` si la clave no es válida o la clave o el valor no son texto bien formado (no se
   * escribió nada); o `storage_failed`, también si el reloj da una hora que no se puede guardar.
   */
  set(key: string, value: string): Result<void, StorageError> {
    if (!SETTING_KEY.safeParse(key).success || !isStorableText(key) || !isStorableText(value)) {
      return err({ code: 'invalid_data' });
    }
    const stamp = storedNow(this.#clock);
    if (stamp === undefined) return err({ code: 'storage_failed' });
    try {
      this.#upsert.run(key, value, stamp);
      return ok(undefined);
    } catch (error) {
      return storageFailure(error);
    }
  }
}
