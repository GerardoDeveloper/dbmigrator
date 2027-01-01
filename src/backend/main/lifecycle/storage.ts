// Paso de almacenamiento del arranque de `core` (001 T041 y T043, §26.1 pasos 1 y 4, historia 6 escenarios 1 y 2):
// carpeta de datos → App DB abierta y migrada con su copia → App DB tomada en exclusiva → barrido de temporales. El
// único bloqueo de `core` es la App DB tomada (`holdAppDb`).
//
// Dos `core` que arrancan a la vez sobre la misma carpeta (la instancia única del shell falló) pueden chocar en
// cualquier punto: los dos abren y migran la misma base, y el almacén no da el bloqueo exclusivo a ninguno mientras el
// otro tenga una conexión abierta. Por eso un choque (la condición `locked` o `concurrent_change`) no es una falla: se
// cierra todo, se espera una pausa al azar y se vuelve a intentar desde la apertura, hasta `MAX_HOLD_ATTEMPTS` veces.
// Quien toma la base primero se queda; el otro sigue chocando y, al agotar los intentos, sale con `already_running`.
// Reintentar no arriesga datos: cada migración es una transacción que termina o se deshace entera, y la apertura saltea
// las que otra ya aplicó (`openAppDb`). No es el reintento prohibido ante una falla ambigua: un choque dice con certeza
// que no se escribió nada. Patrón: ninguno; un bucle con tope de intentos alrededor de los pasos.
import { randomInt } from 'node:crypto';
import { join } from 'node:path';

import type { Logger } from '@application/ports/Logger';
import { storageConditionOf, type AppDbOpenError } from '@infrastructure/app-db/AppDbOpenError';
import { sweepOrphanSnapshots } from '@infrastructure/app-db/appDbBackup';
import { prepareDataDir } from '@infrastructure/app-db/appDbFile';
import { holdAppDb, type HeldAppDb } from '@infrastructure/app-db/heldAppDb';
import { FOUNDATION_MIGRATIONS } from '@infrastructure/app-db/migrations/foundation';
import { openAppDb } from '@infrastructure/app-db/openAppDb';
import { err, ok, type Result } from '@shared/result';

import type { StartupFailure } from '../shell-protocol';
import { appDbFailure, dataDirFailure, holdFailure } from './startup-failure';
import type { UndoStack } from './undo-stack';

/** Nombre de la App DB dentro de la carpeta de datos (plan de 001: `dbmigrator.db`). */
export const APP_DB_FILE_NAME = 'dbmigrator.db';
// Cuántas veces intenta tomar la App DB mientras choca con otra conexión: con la pausa media, cerca de 1 s. Alcanza
// para que el otro `core` termine su apertura (una base propia y chica) y es corto para el usuario que ve el aviso. Se
// cuenta en intentos y no en tiempo para no depender del reloj (uno detenido no deja el arranque colgado).
const MAX_HOLD_ATTEMPTS = 40;
// Pausa al azar entre intentos: si los dos `core` esperaran lo mismo, volverían a chocar en el mismo punto.
const MIN_RETRY_PAUSE_MS = 5;
const MAX_RETRY_PAUSE_MS = 40;
// Celda para `Atomics.wait`: nadie la despierta, así que la espera dura exactamente el tope.
const PAUSE_CELL = new Int32Array(new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT));

/** Por qué el arranque no terminó: falló un paso (con lo que recibe el shell), o se pidió el cierre antes. */
export type StartupStop = { readonly kind: 'failed'; readonly failure: StartupFailure } | { readonly kind: 'aborted' };

/** Lo que comparten los pasos de almacenamiento. */
export interface StepContext {
  readonly logger: Logger;
  readonly teardown: UndoStack;
  readonly signal: AbortSignal;
}

// Un intento que chocó con otra conexión: se cierra todo y se vuelve a intentar.
const COLLIDED = 'collided';

/**
 * Prepara la carpeta de datos, abre, migra y toma la App DB, y recién con la base tomada borra los temporales huérfanos
 * de la copia: con la base tomada, ningún otro `core` puede estar escribiendo uno (el barrido pide la `HeldAppDb`).
 *
 * Contrato: sincrónico, así que la señal solo puede estar disparada desde antes de llamar (SIGTERM no se atiende mientras
 * corre); entonces se para sin tocar la carpeta. Con `ok`, el cierre de la App DB quedó apilado en `context.teardown`;
 * con error no queda ninguna conexión abierta.
 *
 * Errores: `aborted`; `already_running` si otra conexión tiene la base en todos los intentos; las fallas de la carpeta
 * y de la App DB (ver `startup-failure.ts`).
 *
 * Efectos: crea la carpeta si falta, escribe la App DB y su copia, la toma en exclusiva, borra temporales y escribe en
 * el log. Mientras choca con otro `core`, bloquea el hilo hasta `MAX_HOLD_ATTEMPTS` intentos con sus pausas
 * (cerca de 1 s).
 *
 * Complejidad: O(k·(p·log p + m) + f) tiempo y O(1) memoria; k = intentos (hasta `MAX_HOLD_ATTEMPTS`, 1 sin choques),
 * p = páginas de la App DB, m = migraciones, f = entradas de la carpeta de datos.
 *
 * @param dir - Carpeta de datos del usuario.
 * @param context - Logger, pila de deshacer y señal.
 * @returns `ok`, o por qué se paró.
 */
export function openStorage(dir: string, context: StepContext): Result<void, StartupStop> {
  if (context.signal.aborted) return err({ kind: 'aborted' });
  const prepared = prepareDataDir(dir);
  if (!prepared.ok) return err(failed(dataDirFailure(prepared.error)));
  const path = join(dir, APP_DB_FILE_NAME);
  const held = holdWithRetries(path, context);
  if (!held.ok) return held;
  const swept = sweepOrphanSnapshots(held.value);
  if (!swept.ok) context.logger.warn('app db snapshot sweep failed');
  else if (swept.value > 0) context.logger.warn('orphan app db snapshots removed');
  return ok(undefined);
}

/**
 * Intenta abrir y tomar la App DB hasta que sale bien, falla por otra causa que un choque, se pide el cierre o se
 * agotan los intentos.
 *
 * Complejidad: la de `openStorage` sin el barrido.
 *
 * @param path - Ruta de la App DB.
 * @param context - Logger, pila de deshacer y señal.
 * @returns La App DB tomada, o por qué se paró (`already_running` al agotar los intentos).
 */
function holdWithRetries(path: string, context: StepContext): Result<HeldAppDb, StartupStop> {
  for (let attempt = 1; ; attempt += 1) {
    const outcome = openAndHold(path, context);
    if (outcome !== COLLIDED) return outcome;
    if (attempt >= MAX_HOLD_ATTEMPTS) return err(failed({ code: 'already_running' }));
    Atomics.wait(PAUSE_CELL, 0, 0, randomInt(MIN_RETRY_PAUSE_MS, MAX_RETRY_PAUSE_MS + 1));
  }
}

/**
 * Un intento: abre y migra la App DB (sin esperar bloqueos) y la toma en exclusiva. Si choca con otra conexión, cierra
 * la suya y lo dice, para que el otro `core` pueda tomarla.
 *
 * @param path - Ruta de la App DB.
 * @param context - Logger, pila de deshacer y señal.
 * @returns La App DB tomada (su cierre ya quedó apilado), `collided`, o por qué se paró.
 */
function openAndHold(path: string, context: StepContext): Result<HeldAppDb, StartupStop> | typeof COLLIDED {
  const opened = openAppDb({ path, migrations: FOUNDATION_MIGRATIONS, signal: context.signal, busyTimeoutMs: 0 });
  if (!opened.ok) {
    if (opened.error.code === 'aborted') return err({ kind: 'aborted' });
    return collided(opened.error) ? COLLIDED : err(failed(appDbFailure(opened.error)));
  }
  const { connection, backup } = opened.value;
  const held = holdAppDb(connection);
  if (!held.ok) {
    connection.close();
    return held.error.code === 'held' ? COLLIDED : err(failed(holdFailure(held.error)));
  }
  context.teardown.push({
    phase: 'app-db',
    /** Cierra la conexión de la App DB: se vuelca el WAL a la base y se suelta su bloqueo exclusivo. */
    undo: () => {
      connection.close();
    },
  });
  if (backup !== null) context.logger.info('app db migrated after a backup');
  return held;
}

/**
 * Dice si la apertura falló por otra conexión activa sobre la misma base, y no por la base misma.
 *
 * @param error - Error de `openAppDb`.
 * @returns `true` con la condición `locked` (otra conexión tiene el archivo) o con `concurrent_change`.
 */
function collided(error: AppDbOpenError): boolean {
  return error.code === 'concurrent_change' || storageConditionOf(error) === 'locked';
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
