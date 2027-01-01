// Traducción de los errores del arranque a la lista cerrada que recibe el shell (001 T043, §26.1, §26.3, historia 6).
// El shell arma el diálogo con el código; nada del SO, del almacén ni una ruta sale de acá (L-019). Patrón: ninguno; son
// tablas de búsqueda.
import { storageConditionOf, type AppDbOpenError, type StorageCondition } from '@infrastructure/app-db/AppDbOpenError';
import type { InstanceLockError } from '@infrastructure/app-db/instanceLock';

import type { StartupFailureCode } from '../shell-protocol';

// Disco lleno y sin permiso mandan sobre el código del paso, porque dicen qué puede hacer el usuario. Una App DB tomada
// por otra conexión es otro `core` vivo sobre la misma base aunque el archivo de bloqueo se haya borrado o reemplazado.
const BY_CONDITION: Readonly<Record<StorageCondition, StartupFailureCode>> = {
  disk_full: 'no_space',
  permission_denied: 'no_permission',
  locked: 'already_running',
};

const APP_DB: Readonly<Record<AppDbOpenError['code'], StartupFailureCode>> = {
  // La lista de migraciones la arma el composition root: mal armada es un defecto de la app.
  invalid_migrations: 'internal',
  unsafe_path: 'app_db_unavailable',
  read_only: 'no_permission',
  not_a_database: 'app_db_damaged',
  corrupt: 'app_db_damaged',
  unrecognized_database: 'app_db_damaged',
  concurrent_change: 'app_db_unavailable',
  // `aborted` no es una falla: quien llama lo trata como un cierre pedido antes de traducir.
  aborted: 'internal',
  open_failed: 'app_db_unavailable',
  backup_failed: 'app_db_unavailable',
  newer_schema: 'app_db_newer',
  migration_failed: 'app_db_migration_failed',
};

/**
 * Código para el shell de un error al abrir la App DB.
 *
 * Complejidad: O(1) tiempo y memoria.
 *
 * @param error - Error de `openAppDb`.
 * @returns `no_space`, `no_permission` o `already_running` (la base la tiene otra conexión) si el código del almacén lo
 * dice; si no, el del paso.
 */
export function appDbFailure(error: AppDbOpenError): StartupFailureCode {
  return byStorageCode(error) ?? APP_DB[error.code];
}

/**
 * Código para el shell de un error al tomar la carpeta de datos.
 *
 * Complejidad: O(1) tiempo y memoria.
 *
 * @param error - Error de `InstanceLock.acquire`.
 * @returns `already_running` si otro `core` la tiene; `no_space` o `no_permission` si el código lo dice; si no,
 * `data_dir_unavailable`.
 */
export function lockFailure(error: InstanceLockError): StartupFailureCode {
  if (error.code === 'held') return 'already_running';
  if (error.code === 'read_only') return 'no_permission';
  return byStorageCode(error) ?? 'data_dir_unavailable';
}

/**
 * Código para el shell si el almacén dice disco lleno, sin permiso o tomado por otra conexión.
 *
 * @param error - Error con `storageCode` opcional.
 * @returns `no_space`, `no_permission`, `already_running` o `undefined`.
 */
function byStorageCode(error: AppDbOpenError): StartupFailureCode | undefined {
  const condition = storageConditionOf(error);
  return condition === undefined ? undefined : BY_CONDITION[condition];
}
