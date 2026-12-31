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

export function createAppInfoHandler(info: AppInfo): IpcHandler<IpcRequest<'app:getInfo'>, IpcResponse<'app:getInfo'>> {
  return () => Promise.resolve({ ok: true, value: info });
}
