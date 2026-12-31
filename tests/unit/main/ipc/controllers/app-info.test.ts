// Handler de app:getInfo (012 T002, 001 T031): arma AppInfo con los argumentos del shell y el SO, mapea win32 a
// windows y rechaza un SO no soportado; la respuesta pasa el esquema del contrato.
import { describe, expect, it } from 'vitest';

import { buildAppInfo, createAppInfoHandler } from '@main/ipc/controllers/app-info';
import { AppInfo } from '@shared/contracts/ipc';

const ARGS = { appVersion: '1.0.0', userDataDir: '/d', logsDir: '/d/logs', secretsBackend: 'master_password' } as const;
const HOST = { platform: 'linux', release: '6.1.0', arch: 'x64', tempDir: '/tmp' };

describe('buildAppInfo', () => {
  it('builds an AppInfo that the contract accepts', () => {
    const info = buildAppInfo(ARGS, HOST);

    expect(info).toEqual({
      ok: true,
      value: {
        version: '1.0.0',
        os: { platform: 'linux', release: '6.1.0', arch: 'x64' },
        dataPaths: { userData: '/d', logs: '/d/logs', temp: '/tmp' },
        secretsBackend: 'master_password',
      },
    });
    expect(info.ok && AppInfo.safeParse(info.value).success).toBe(true);
  });

  it('maps win32 to windows', () => {
    const info = buildAppInfo(ARGS, { ...HOST, platform: 'win32' });

    expect(info.ok && info.value.os.platform).toBe('windows');
  });

  it.each(['darwin', 'constructor', '__proto__'])('rejects the platform %s', (platform) => {
    expect(buildAppInfo(ARGS, { ...HOST, platform })).toEqual({
      ok: false,
      error: { code: 'CORE_UNSUPPORTED_PLATFORM' },
    });
  });
});

describe('createAppInfoHandler', () => {
  it('answers with the info it was built with', async () => {
    const info = buildAppInfo(ARGS, HOST);
    if (!info.ok) throw new Error('AppInfo de prueba inválido');

    expect(await createAppInfoHandler(info.value)({}, new AbortController().signal)).toEqual({
      ok: true,
      value: info.value,
    });
  });
});
