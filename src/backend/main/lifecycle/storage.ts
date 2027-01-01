// Paso de almacenamiento del arranque de `core` (001 T041 y T043, §26.1 pasos 1 y 4, historia 6 escenarios 1 y 2):
// carpeta de datos con su bloqueo → App DB abierta y migrada con su copia → App DB tomada en exclusiva → barrido de
// temporales. Son dos bloqueos (ver `instanceLock.ts`): el de la carpeta elige en un solo paso a un único `core` antes
// de abrir la App DB, así dos `core` que llegan a la vez nunca chocan dentro de la base, y el de la App DB la ata a la
// base misma por si alguien borra o reemplaza `dbmigrator.lock`. Sin reintentos: quien no toma la carpeta sale con
// `already_running`. Patrón: ninguno; una lista de pasos con su deshacer.
import { join } from 'node:path';

import type { Logger } from '@application/ports/Logger';
import { sweepOrphanSnapshots } from '@infrastructure/app-db/appDbBackup';
import { holdAppDb, InstanceLock } from '@infrastructure/app-db/instanceLock';
import { FOUNDATION_MIGRATIONS } from '@infrastructure/app-db/migrations/foundation';
import { openAppDb, type OpenedAppDb } from '@infrastructure/app-db/openAppDb';
import { err, ok, type Result } from '@shared/result';

import type { StartupFailure } from '../shell-protocol';
import { appDbFailure, holdFailure, lockFailure } from './startup-failure';
import type { UndoStack } from './undo-stack';

/** Nombre de la App DB dentro de la carpeta de datos (plan de 001: `dbmigrator.db`). */
export const APP_DB_FILE_NAME = 'dbmigrator.db';

/** Por qué el arranque no terminó: falló un paso (con lo que recibe el shell), o se pidió el cierre antes. */
export type StartupStop = { readonly kind: 'failed'; readonly failure: StartupFailure } | { readonly kind: 'aborted' };

/** Lo que comparten los pasos de almacenamiento. */
export interface StepContext {
  readonly logger: Logger;
  readonly teardown: UndoStack;
  readonly signal: AbortSignal;
}

/**
 * Toma la carpeta de datos, abre la App DB, ata el bloqueo a la base y recién entonces borra los temporales huérfanos
 * de la copia: con la base tomada, ningún otro `core` puede estar escribiendo uno, aunque alguien haya borrado o
 * reemplazado `dbmigrator.lock`.
 *
 * Contrato: sincrónico, así que la señal solo puede estar disparada desde antes de llamar (SIGTERM no se atiende
 * mientras corre); entonces se para sin tocar la carpeta. Lo que arranca queda apilado en `context.teardown` (el
 * bloqueo antes que la App DB, así se suelta después de cerrarla), también con error.
 *
 * Errores: `aborted`; `already_running` si otro `core` tiene la carpeta o la base; las fallas de la carpeta y de la
 * App DB (ver `startup-failure.ts`).
 *
 * Efectos: crea la carpeta si falta, toma su bloqueo, escribe la App DB y su copia, la toma en exclusiva, borra
 * temporales y escribe en el log.
 *
 * Complejidad: O(p·log p + m + f) tiempo y O(1) memoria; p = páginas de la App DB, m = migraciones, f = entradas de la
 * carpeta de datos.
 *
 * @param dir - Carpeta de datos del usuario.
 * @param context - Logger, pila de deshacer y señal.
 * @returns `ok`, o por qué se paró.
 */
export function openStorage(dir: string, context: StepContext): Result<void, StartupStop> {
  const lock = lockDataDir(dir, context);
  if (!lock.ok) return lock;
  const path = join(dir, APP_DB_FILE_NAME);
  const opened = openDatabase(path, context);
  if (!opened.ok) return opened;
  const held = holdAppDb(lock.value, opened.value);
  if (!held.ok) return err(failed(holdFailure(held.error)));
  const swept = sweepOrphanSnapshots(lock.value, path);
  if (!swept.ok) context.logger.warn('app db snapshot sweep failed');
  else if (swept.value > 0) context.logger.warn('orphan app db snapshots removed');
  return ok(undefined);
}

/**
 * Crea la carpeta de datos si falta y toma su bloqueo, sin esperar.
 *
 * @param dir - Carpeta de datos del usuario.
 * @param context - Logger, pila de deshacer y señal.
 * @returns El bloqueo (su liberación ya quedó apilada), `aborted`, o la falla (`already_running` o
 * `data_dir_unavailable`, con su condición).
 */
function lockDataDir(dir: string, context: StepContext): Result<InstanceLock, StartupStop> {
  if (context.signal.aborted) return err({ kind: 'aborted' });
  const lock = InstanceLock.acquire(dir);
  if (!lock.ok) return err(failed(lockFailure(lock.error)));
  context.teardown.push({
    phase: 'instance-lock',
    /** Suelta la carpeta de datos, después de cerrar la App DB: recién entonces otro `core` puede abrirla. */
    undo: () => {
      lock.value.release();
    },
  });
  return ok(lock.value);
}

/**
 * Abre y migra la App DB, con la copia `.bak-<versión>` antes de migrar. Sin espera por bloqueo: con la carpeta tomada,
 * una base ocupada solo puede ser de otro `core` vivo (o de una herramienta externa), y el usuario tiene que saberlo
 * enseguida (`already_running`).
 *
 * @param path - Ruta de la App DB.
 * @param context - Logger, pila de deshacer y señal.
 * @returns La conexión abierta (su cierre ya quedó apilado), `aborted` (entre migraciones), o la falla de la App DB.
 */
function openDatabase(path: string, context: StepContext): Result<OpenedAppDb['connection'], StartupStop> {
  const db = openAppDb({ path, migrations: FOUNDATION_MIGRATIONS, signal: context.signal, busyTimeoutMs: 0 });
  if (!db.ok) return db.error.code === 'aborted' ? err({ kind: 'aborted' }) : err(failed(appDbFailure(db.error)));
  const connection = db.value.connection;
  context.teardown.push({
    phase: 'app-db',
    /** Cierra la conexión de la App DB; al cerrarla se vuelca el WAL a la base y se suelta su bloqueo exclusivo. */
    undo: () => {
      connection.close();
    },
  });
  if (db.value.backup !== null) context.logger.info('app db migrated after a backup');
  return ok(connection);
}

/**
 * Arma un `StartupStop` de falla.
 *
 * @param failure - Paso y condición.
 * @returns La falla.
 */
function failed(failure: StartupFailure): StartupStop {
  return { kind: 'failed', failure };
}
