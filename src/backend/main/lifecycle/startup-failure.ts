// Traducción de los errores del arranque a lo que recibe el shell (001 T043, §26.1, §26.3, historia 6): el paso que
// falló, de una lista cerrada, y la condición (disco lleno o sin permiso) si el SO o el almacén la dijeron. El shell
// arma el diálogo con eso; nada del SO, del almacén ni una ruta sale de acá (L-019). Patrón: ninguno; son tablas de
// búsqueda.
import { storageConditionOf, type AppDbOpenError, type StorageCondition } from '@infrastructure/app-db/AppDbOpenError';
import type { InstanceLockError } from '@infrastructure/app-db/instanceLock';

import type { StartupFailure, StartupFailureCode, StartupFailureCondition } from '../shell-protocol';

const BY_CONDITION: Readonly<Record<StorageCondition, StartupFailureCondition | undefined>> = {
  disk_full: 'no_space',
  permission_denied: 'no_permission',
  // `locked` no es una condición para el usuario: la App DB tomada por otra conexión es otro `core` vivo, y eso es el
  // paso (`already_running`), no un detalle del diálogo.
  locked: undefined,
};

const APP_DB: Readonly<Record<AppDbOpenError['code'], StartupFailureCode>> = {
  // La lista de migraciones la arma el composition root: mal armada es un defecto de la app.
  invalid_migrations: 'internal',
  unsafe_path: 'app_db_unavailable',
  read_only: 'app_db_unavailable',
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
 * Falla para el shell de un error al abrir o migrar la App DB.
 *
 * Complejidad: O(1) tiempo y memoria.
 *
 * @param error - Error de `openAppDb`.
 * @returns `already_running` si otra conexión tiene la base; si no, el código del paso, con `no_space` o
 * `no_permission` cuando el almacén o el SO lo dicen (`read_only` es siempre `no_permission`).
 */
export function appDbFailure(error: AppDbOpenError): StartupFailure {
  const condition = storageConditionOf(error);
  if (condition === 'locked') return { code: 'already_running' };
  return withCondition(APP_DB[error.code], error.code === 'read_only' ? 'no_permission' : conditionOf(condition));
}

/**
 * Falla para el shell de un error al tomar la carpeta de datos.
 *
 * Complejidad: O(1) tiempo y memoria.
 *
 * @param error - Error de `InstanceLock.acquire`.
 * @returns `already_running` si otro `core` la tiene; si no, `data_dir_unavailable`, con `no_space` o `no_permission`
 * cuando el SO lo dice (`read_only` es siempre `no_permission`).
 */
export function lockFailure(error: InstanceLockError): StartupFailure {
  if (error.code === 'held') return { code: 'already_running' };
  const condition = error.code === 'read_only' ? 'no_permission' : conditionOf(storageConditionOf(error));
  return withCondition('data_dir_unavailable', condition);
}

/**
 * Falla para el shell de un error al tomar la App DB en exclusiva (`holdAppDb`).
 *
 * Complejidad: O(1) tiempo y memoria.
 *
 * @param error - Error de `holdAppDb`.
 * @returns `already_running` si otra conexión la tiene; si no, lo mismo que `appDbFailure`.
 */
export function holdFailure(error: InstanceLockError): StartupFailure {
  return error.code === 'held' ? { code: 'already_running' } : appDbFailure(error);
}

/**
 * Condición para el usuario de lo que dijo el almacén.
 *
 * @param condition - Lo que devolvió `storageConditionOf`.
 * @returns `no_space`, `no_permission` o `undefined` (también con `locked`, que no es para el usuario).
 */
function conditionOf(condition: StorageCondition | undefined): StartupFailureCondition | undefined {
  return condition === undefined ? undefined : BY_CONDITION[condition];
}

/**
 * Arma la falla sin la clave `condition` cuando no hay, para respetar `exactOptionalPropertyTypes` y el esquema
 * estricto del protocolo.
 *
 * @param code - Paso que falló.
 * @param condition - Condición, si se sabe.
 * @returns La falla.
 */
function withCondition(code: StartupFailureCode, condition: StartupFailureCondition | undefined): StartupFailure {
  return condition === undefined ? { code } : { code, condition };
}
