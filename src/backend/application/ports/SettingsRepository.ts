// Puerto Repository de la configuración guardada (001 T042, §14 `settings`, Art. XVIII 1.9.0). Lo implementa
// el adaptador de infrastructure/app-db.
import type { Result } from '@shared/result';

import type { DamagedRecord, StorageError } from './StorageError';

/** Un valor de configuración válido, tal como se guardó. `updatedAt` es ISO 8601 en UTC. */
export interface SettingRecord {
  readonly status: 'valid';
  readonly key: string;
  readonly value: string;
  readonly updatedAt: string;
}

/** Lo que devuelve una lectura: el valor válido o la marca de dañado, nunca un registro descartado. */
export type SettingEntry = SettingRecord | DamagedRecord<string>;

/**
 * Configuración clave → valor de texto. Patrón: Repository (Art. XVIII), porque la App DB es un almacén propio
 * persistente y la aplicación no debe conocer su SQL.
 */
export interface SettingsRepository {
  /**
   * Lee una clave. Una fila dañada vuelve marcada, no se descarta.
   *
   * @param key - Clave a leer.
   * @returns La entrada válida o dañada; `undefined` si no existe; o `storage_failed`.
   */
  get(key: string): Result<SettingEntry | undefined, StorageError>;
  /**
   * Crea o reemplaza una clave con la hora del reloj inyectado. Lo que no se leería igual no se guarda.
   *
   * @param key - Clave, de 1 a 200 caracteres de texto bien formado.
   * @param value - Valor de texto bien formado.
   * @returns `ok`; `invalid_data` si la clave o el valor no se pueden guardar para leerlos igual; o `storage_failed`.
   */
  set(key: string, value: string): Result<void, StorageError>;
}
