// Repository de la configuración guardada sobre la tabla `settings` de la App DB (001 T042, §14). Patrón: Repository
// (Art. XVIII 1.9.0), porque la App DB es un almacén propio; las sentencias se preparan una vez por instancia.
import type { Database, Statement } from 'better-sqlite3';
import { z } from 'zod';

import type { Clock } from '@application/ports/Clock';
import type { SettingEntry, SettingsRepository } from '@application/ports/SettingsRepository';
import type { StorageError } from '@application/ports/StorageError';
import { err, ok, type Result } from '@shared/result';

import { STORED_TIMESTAMP, storageFailure, storedNow } from './storedRows';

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
   * @param db - Conexión abierta por openAppDb, ya migrada.
   * @param clock - Reloj para `updated_at`.
   * @throws El error de SQLite si la tabla no existe (la base no se migró: error de programación).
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
   * existe, o `storage_failed`.
   */
  get(key: string): Result<SettingEntry | undefined, StorageError> {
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
   * Crea o reemplaza una clave.
   *
   * Complejidad: O(log n); n = claves guardadas.
   *
   * @param key - Clave, de 1 a {@link MAX_SETTING_KEY_LENGTH} caracteres.
   * @param value - Valor de texto.
   * @returns `ok`, `invalid_data` si la clave no es válida, o `storage_failed`.
   */
  set(key: string, value: string): Result<void, StorageError> {
    if (!SETTING_KEY.safeParse(key).success) return err({ code: 'invalid_data' });
    try {
      this.#upsert.run(key, value, storedNow(this.#clock));
      return ok(undefined);
    } catch (error) {
      return storageFailure(error);
    }
  }
}
