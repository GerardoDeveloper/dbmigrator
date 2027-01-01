// Errores esperados de los Repository de datos propios de la app (001 T042, §14, Art. XVIII 1.9.0). Los comparten
// SettingsRepository y DraftRepository: ninguno lleva el mensaje del almacén, que puede repetir SQL o datos (L-019).

/**
 * Falla esperada de un Repository.
 *
 * - `invalid_data`: el valor a guardar no cumple su esquema o no se puede serializar; no se escribió nada.
 * - `storage_failed`: el almacén rechazó la operación (disco lleno, base de solo lectura, bloqueada…). `storageCode`
 *   es el código del almacén o del SO (`ENOSPC`, `EACCES`), solo si tiene la forma de un código conocido.
 */
export type StorageError =
  { readonly code: 'invalid_data' } | { readonly code: 'storage_failed'; readonly storageCode?: string };

/**
 * Registro leído que no pasó la validación al leer (§14: se marca como dañado y se informa, nunca se descarta en
 * silencio). `reason` es un código cerrado; el contenido del registro no viaja.
 */
export interface DamagedRecord<K> {
  readonly status: 'damaged';
  readonly key: K;
  readonly reason: 'invalid_row' | 'invalid_json' | 'invalid_data';
}
