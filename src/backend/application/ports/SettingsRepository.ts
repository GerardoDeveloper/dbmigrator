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
  /** Lee `key`; `undefined` si no existe. */
  get(key: string): Result<SettingEntry | undefined, StorageError>;
  /** Crea o reemplaza `key` con `value` y la hora del reloj inyectado. */
  set(key: string, value: string): Result<void, StorageError>;
}
