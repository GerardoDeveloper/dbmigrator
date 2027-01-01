// Arranque ordenado de `core` (001 T043, §26.1 pasos 2, 4, 5 y 6, FR-019): logs → carpeta de datos con su bloqueo →
// App DB con sus migraciones y copia, tomada en exclusiva → barrido de temporales → vault → controladores IPC. Cada
// paso que arranca apila su deshacer en la `UndoStack`; si uno falla, quien llama deshace lo apilado en orden inverso.
// Los pasos son sincrónicos: mientras corren, el bucle de eventos no atiende SIGTERM ni el cierre de stdin, así que
// durante el arranque el tope de 2 s de 012 FR-008 descansa en la señal de muerte del padre (el shell que muere mata a
// `core`), y la señal de cierre se mira entre pasos. Lanzar `engine` y aceptar pedidos viene después (`runCore`). La
// instancia única, la ventana, la CSP y el diálogo son del shell (012 FR-004); el TraceStore (002), el banner de
// reanudación y la búsqueda de actualizaciones (001 T044) se suman acá cuando existan. Patrón: ninguno; una lista de
// pasos con su deshacer.
import type { Clock } from '@application/ports/Clock';
import type { Logger } from '@application/ports/Logger';
import {
  createProcessLogging,
  createRendererLogging,
  type ProcessLogging,
  type RendererLogging,
} from '@infrastructure/logging/createProcessLogging';
import { nodeLogFileSystem } from '@infrastructure/logging/LogFileSystem';
import { LockedSecretVault } from '@infrastructure/secrets/LockedSecretVault';
import { ok, type Result } from '@shared/result';

import type { CoreArgs } from '../core-args';
import { createAppInfoHandler, type AppInfo } from '../ipc/controllers/app-info';
import { createLogWriteHandler, RENDERER_LOG_RATE } from '../ipc/controllers/log-write';
import { createIpcRouter, type IpcRouter } from '../ipc/router';
import { openStorage, type StartupStop } from './storage';
import type { UndoStack } from './undo-stack';

export { APP_DB_FILE_NAME, type StartupStop } from './storage';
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
 * Efectos: crea la carpeta de datos, toma su bloqueo, abre y migra la App DB, la toma en exclusiva, borra los temporales huérfanos de la
 * copia y escribe en el log. Complejidad: la de `openStorage`, O(1) memoria.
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
    if (storage.error.kind === 'failed') logger.error('core startup failed', { phase: storage.error.failure.code });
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
