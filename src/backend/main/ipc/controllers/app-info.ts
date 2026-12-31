// Handler de `app:getInfo` (001 T031, 012 T002): datos de diagnóstico de la app, armados una vez al arrancar desde los
// argumentos del shell y el SO. La respuesta la valida `safeHandler` con `AppInfo`; nunca trae una credencial.
import type { IpcRequest, IpcResponse } from '@shared/contracts/ipc';
import type { Result } from '@shared/result';

import type { IpcHandler } from '../safeHandler';

/** Respuesta de `app:getInfo`, según el contrato. */
export type AppInfo = IpcResponse<'app:getInfo'>;

/** Datos del SO que entran en `AppInfo.os`, tal como los da Node. */
export interface HostSystem {
  readonly platform: string;
  readonly release: string;
  readonly arch: string;
  readonly tempDir: string;
}

/** Lo que el shell pasa por `argv` y entra en la respuesta. */
export interface AppInfoArgs {
  readonly appVersion: string;
  readonly userDataDir: string;
  readonly logsDir: string;
  readonly secretsBackend: AppInfo['secretsBackend'];
}

/** El SO no es uno de los soportados por `AppInfo.os.platform` (Linux y Windows). */
export interface UnsupportedPlatformError {
  readonly code: 'CORE_UNSUPPORTED_PLATFORM';
}

// Nombre de Node → nombre del contrato. Un `Map` para no mirar la cadena de prototipos con `process.platform`.
const PLATFORMS: ReadonlyMap<string, AppInfo['os']['platform']> = new Map([
  ['linux', 'linux'],
  ['win32', 'windows'],
]);

/**
 * Arma los datos de diagnóstico de `app:getInfo`, con el SO traducido al nombre del contrato.
 *
 * Porqué: el mapa `PLATFORMS` traduce el nombre de Node (`win32`) al del contrato (`windows`). Un SO fuera del mapa no
 * se responde: el arranque falla antes de atender pedidos.
 *
 * Errores: `CORE_UNSUPPORTED_PLATFORM` si el SO no es Linux ni Windows.
 *
 * Efectos: ninguno. Complejidad: O(1) tiempo y memoria.
 *
 * @param args - Datos que el shell pasó por `argv`.
 * @param host - Datos del SO, tomados por el composition root.
 * @returns La respuesta lista para el router, o `err` con el código.
 */
export function buildAppInfo(args: AppInfoArgs, host: HostSystem): Result<AppInfo, UnsupportedPlatformError> {
  const platform = PLATFORMS.get(host.platform);
  if (platform === undefined) return { ok: false, error: { code: 'CORE_UNSUPPORTED_PLATFORM' } };
  return {
    ok: true,
    value: {
      version: args.appVersion,
      os: { platform, release: host.release, arch: host.arch },
      dataPaths: { userData: args.userDataDir, logs: args.logsDir, temp: host.tempDir },
      secretsBackend: args.secretsBackend,
    },
  };
}

/**
 * Crea el handler de `app:getInfo`, que responde siempre el mismo `AppInfo`.
 *
 * Porqué: los datos se arman una vez al arrancar. Así el handler no toca el SO ni el disco en cada pedido. La respuesta
 * la valida `safeHandler` con el contrato `AppInfo`.
 *
 * Efectos: ninguno. Complejidad: O(1) por pedido; comparte `info`, sin copiarlo.
 *
 * @param info - Datos ya armados por `buildAppInfo`.
 * @returns Handler que resuelve `ok` con `info`, sin mirar el pedido.
 */
export function createAppInfoHandler(info: AppInfo): IpcHandler<IpcRequest<'app:getInfo'>, IpcResponse<'app:getInfo'>> {
  return () => Promise.resolve({ ok: true, value: info });
}
