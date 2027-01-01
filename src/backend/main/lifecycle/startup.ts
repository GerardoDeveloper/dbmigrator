// Arranque ordenado de `core` (001 T043, §26.1 pasos 2, 4, 5 y 6, FR-019): logs → carpeta de datos con su bloqueo →
// App DB con sus migraciones y copia, tomada en exclusiva → barrido de temporales → vault → controladores IPC. Cada
// paso que arranca apila su deshacer en la `UndoStack`; si uno falla, quien llama deshace lo apilado en orden inverso.
// Lanzar `engine` y aceptar pedidos viene después (`runCore`). La instancia única, la ventana, la CSP y el diálogo son
// del shell (012 FR-004); el TraceStore (002), el banner de reanudación y la búsqueda de actualizaciones (001 T044) se
// suman acá cuando existan. Patrón: ninguno; una lista de pasos con su deshacer.
import { join } from 'node:path';

import type { Clock } from '@application/ports/Clock';
import type { Logger } from '@application/ports/Logger';
import { sweepOrphanSnapshots } from '@infrastructure/app-db/appDbBackup';
import { holdAppDb, InstanceLock } from '@infrastructure/app-db/instanceLock';
import { FOUNDATION_MIGRATIONS } from '@infrastructure/app-db/migrations/foundation';
import { openAppDb, type OpenedAppDb } from '@infrastructure/app-db/openAppDb';
import {
  createProcessLogging,
  createRendererLogging,
  type ProcessLogging,
  type RendererLogging,
} from '@infrastructure/logging/createProcessLogging';
import { nodeLogFileSystem } from '@infrastructure/logging/LogFileSystem';
import { LockedSecretVault } from '@infrastructure/secrets/LockedSecretVault';
import { err, ok, type Result } from '@shared/result';

import type { CoreArgs } from '../core-args';
import { createAppInfoHandler, type AppInfo } from '../ipc/controllers/app-info';
import { createLogWriteHandler, RENDERER_LOG_RATE } from '../ipc/controllers/log-write';
import { createIpcRouter, type IpcRouter } from '../ipc/router';
import type { StartupFailureCode } from '../shell-protocol';
import { appDbFailure, lockFailure } from './startup-failure';
import type { UndoStack } from './undo-stack';

/** Nombre de la App DB dentro de la carpeta de datos (plan de 001: `dbmigrator.db`). */
export const APP_DB_FILE_NAME = 'dbmigrator.db';
// Plazo para vaciar los logs al apagar: entra en el margen que deja 012 FR-008 (ver `FLUSH_DEADLINE_MS` en `index.ts`).
const LOG_CLOSE_DEADLINE_MS = 250;
// Nivel mínimo de los archivos de log; lo hace configurable el centro de configuración (006).
const LOG_LEVEL = 'info';

/** Lo que necesita el arranque: argumentos validados, datos de la app, reloj y el logger mínimo a stderr. */
export interface StartupInput {
  readonly args: CoreArgs;
  readonly info: AppInfo;
  readonly clock: Clock;
  readonly stderrLogger: Logger;
}

/** Lo que queda listo para atender pedidos. */
export interface CoreServices {
  readonly logger: Logger;
  readonly router: IpcRouter;
}

/** Por qué el arranque no terminó: falló un paso (con su código para el shell), o se pidió el cierre antes. */
export type StartupStop = { readonly kind: 'failed'; readonly code: StartupFailureCode } | { readonly kind: 'aborted' };

/** Logs de `core`: los propios y los del renderer. */
interface CoreLogging {
  readonly own: ProcessLogging;
  readonly renderer: RendererLogging;
}

/**
 * Corre los pasos del arranque en orden y apila el deshacer de cada uno en `teardown`.
 *
 * Contrato: con error, lo que ya arrancó queda apilado; quien llama hace `teardown.unwind()` en los dos casos. La señal
 * se mira entre pasos: los pasos son sincrónicos, así que una migración en curso termina o se deshace entera
 * (`openAppDb` también la mira entre migraciones).
 *
 * Errores: devuelve `failed` con un código de la lista cerrada, o `aborted`. Puede lanzar si algo inesperado lanza
 * (un defecto): quien llama lo trata como `internal`.
 *
 * Efectos: crea la carpeta de datos, toma su bloqueo, abre y migra la App DB, toma su bloqueo exclusivo, borra los
 * temporales huérfanos de la copia y escribe en el log. Complejidad: O(p·log p + m + f) tiempo y O(1) memoria; p =
 * páginas de la App DB, m = migraciones, f = entradas de la carpeta de datos.
 *
 * @param input - Argumentos, datos de la app, reloj y logger a stderr.
 * @param teardown - Pila donde cada paso deja su deshacer.
 * @param signal - Pide el cierre antes de terminar.
 * @returns El logger y el router listos, o por qué se paró.
 */
export function startServices(
  input: StartupInput,
  teardown: UndoStack,
  signal: AbortSignal,
): Result<CoreServices, StartupStop> {
  const logs = createCoreLogging(input);
  teardown.push({
    phase: 'logs',
    /**
     * Vacía los logs, último paso del cierre; lo que no entra en el plazo se pierde (012 FR-008).
     *
     * @returns Promesa que se cumple al cerrar los archivos.
     */
    undo: () => closeCoreLogging(logs),
    deadlineMs: LOG_CLOSE_DEADLINE_MS,
  });
  const logger = logs.own.logger;
  const storage = openStorage(input.args.userDataDir, { logger, teardown, signal });
  if (!storage.ok) {
    if (storage.error.kind === 'failed') logger.error('core startup failed', { phase: storage.error.code });
    return storage;
  }
  // Hasta 003 T012 el vault no recibe la clave maestra: queda bloqueado y se vuelve a bloquear al cerrar.
  const vault = new LockedSecretVault();
  teardown.push({
    phase: 'vault',
    /** Bloquea el vault: borra de memoria lo que tenga antes de cerrar la App DB. */
    undo: () => {
      vault.lock();
    },
  });
  const router = createCoreRouter(input, logs);
  logger.info('core ready');
  return ok({ logger, router });
}

/** Lo que comparten los pasos de almacenamiento. */
interface StepContext {
  readonly logger: Logger;
  readonly teardown: UndoStack;
  readonly signal: AbortSignal;
}

/**
 * Toma la carpeta de datos, abre la App DB, ata el bloqueo a la base y recién entonces borra los temporales huérfanos
 * de la copia: con la base tomada, ningún otro `core` puede estar escribiendo uno, aunque alguien haya borrado o
 * reemplazado `dbmigrator.lock`.
 *
 * @param dir - Carpeta de datos del usuario.
 * @param context - Logger, pila de deshacer y señal.
 * @returns `ok`, o por qué se paró.
 */
function openStorage(dir: string, context: StepContext): Result<void, StartupStop> {
  const path = join(dir, APP_DB_FILE_NAME);
  const lock = lockDataDir(dir, context);
  if (!lock.ok) return lock;
  const opened = openDatabase(path, context);
  if (!opened.ok) return opened;
  const held = holdAppDb(lock.value, opened.value);
  if (!held.ok) return err(failed(lockFailure(held.error)));
  const swept = sweepOrphanSnapshots(lock.value, path);
  if (!swept.ok) context.logger.warn('app db snapshot sweep failed');
  else if (swept.value > 0) context.logger.warn('orphan app db snapshots removed');
  return ok(undefined);
}

/**
 * Crea la carpeta de datos si falta y toma su bloqueo.
 *
 * @param dir - Carpeta de datos del usuario.
 * @param context - Logger, pila de deshacer y señal.
 * @returns El bloqueo, `aborted`, o la falla (`already_running`, `no_permission`, `no_space`, `data_dir_unavailable`).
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
 * una base ocupada solo puede ser de otro `core` vivo, y el usuario tiene que saberlo enseguida (`already_running`).
 *
 * @param path - Ruta de la App DB.
 * @param context - Logger, pila de deshacer y señal.
 * @returns La conexión abierta (su cierre ya quedó apilado), `aborted` (entre migraciones), o la falla de la App DB.
 */
function openDatabase(path: string, context: StepContext): Result<OpenedAppDb['connection'], StartupStop> {
  if (context.signal.aborted) return err({ kind: 'aborted' });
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
 * @param code - Código de la lista cerrada.
 * @returns La falla.
 */
function failed(code: StartupFailureCode): StartupStop {
  return { kind: 'failed', code };
}

/**
 * Arma los logs de `core` y del renderer en la carpeta que eligió el shell. No abren archivos hasta la primera línea,
 * y un problema con los archivos va al espejo en stderr: este paso no falla.
 *
 * @param input - Carpeta de logs, reloj y espejo en stderr.
 * @returns Los logs.
 */
function createCoreLogging(input: StartupInput): CoreLogging {
  const parts = {
    fs: nodeLogFileSystem,
    clock: input.clock,
    dir: input.args.logsDir,
    level: LOG_LEVEL,
    mirror: input.stderrLogger,
  } as const;
  return { own: createProcessLogging(parts, 'core'), renderer: createRendererLogging(parts) };
}

/**
 * Vacía y cierra los logs de `core` y del renderer. Nunca rechaza.
 *
 * @param logs - Logs de `createCoreLogging`.
 */
async function closeCoreLogging(logs: CoreLogging): Promise<void> {
  await Promise.all([logs.own.close(), logs.renderer.close()]);
}

/**
 * Registra los controladores IPC de hoy: `app:getInfo` y `log:write`.
 *
 * @param input - Datos de la app y reloj.
 * @param logs - Logs de `core` y del renderer.
 * @returns El router.
 */
function createCoreRouter(input: StartupInput, logs: CoreLogging): IpcRouter {
  const logger = logs.own.logger;
  return createIpcRouter(
    {
      'app:getInfo': createAppInfoHandler(input.info),
      'log:write': createLogWriteHandler({
        sink: logs.renderer.log,
        clock: input.clock,
        logger,
        rate: RENDERER_LOG_RATE,
      }),
    },
    logger,
  );
}
