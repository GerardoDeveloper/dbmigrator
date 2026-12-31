// Router IPC (001 T029 y T031): despacha solo los canales del mapa único, cada uno por su safeHandler, y rechaza
// cualquier otro nombre (incluidos los de la cadena de prototipos) sin citarlo.
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { createIpcRouter, type IpcHandlers } from '@main/ipc/router';
import { ipcFailure } from '@main/ipc/safeHandler';
import { type IpcResponse } from '@shared/contracts/ipc';
import { ok } from '@shared/result';

import { RecordingLogger } from '../../../support/logger';
import { PROPERTY_PARAMS } from '../../../support/property';
import { ignoreLogWrite } from '../../../support/ipc-handlers.ts';

const INFO: IpcResponse<'app:getInfo'> = {
  version: '0.1.0',
  os: { platform: 'windows', release: '10.0.26100', arch: 'x64' },
  dataPaths: { userData: 'C:\\Users\\u\\AppData\\Roaming\\DBMigrator', logs: 'C:\\logs', temp: 'C:\\Temp' },
  secretsBackend: 'master_password',
};

/** Arma un router con el handler de `app:getInfo` que devuelve `INFO` y cuenta sus llamadas. */
function router() {
  const logger = new RecordingLogger();
  const calls = { count: 0 };
  const handlers: IpcHandlers = {
    'app:getInfo': () => {
      calls.count += 1;
      return Promise.resolve(ok(INFO));
    },
    'log:write': ignoreLogWrite,
  };
  return { logger, calls, router: createIpcRouter(handlers, logger) };
}

const signal = (): AbortSignal => new AbortController().signal;

describe('createIpcRouter', () => {
  it('dispatches app:getInfo through its contract', async () => {
    const { router: subject } = router();

    expect(await subject.dispatch('app:getInfo', {}, signal())).toStrictEqual({ ok: true, data: INFO });
  });

  it('validates the request of a known channel', async () => {
    const { router: subject, calls } = router();

    expect(await subject.dispatch('app:getInfo', { password: 'x' }, signal())).toStrictEqual(
      ipcFailure('IPC_INVALID_REQUEST'),
    );
    expect(calls.count).toBe(0);
  });

  it.each<unknown>([
    '__proto__',
    'constructor',
    'toString',
    'hasOwnProperty',
    'plugins:list',
    '',
    42,
    null,
    undefined,
    {},
  ])('rejects the channel %j without calling any handler or citing it', async (channel) => {
    const { router: subject, calls, logger } = router();

    expect(await subject.dispatch(channel, {}, signal())).toStrictEqual(ipcFailure('IPC_UNKNOWN_CHANNEL'));
    expect(calls.count).toBe(0);
    expect(logger.entries).toStrictEqual([{ level: 'warn', msg: 'ipc channel rejected', fields: undefined }]);
  });

  it('rejects every string outside the map (property)', async () => {
    const { router: subject, calls } = router();
    await fc.assert(
      fc.property(
        fc.string().filter((name) => name !== 'app:getInfo'),
        async (name) => {
          const result = await subject.dispatch(name, {}, signal());
          return !result.ok && result.error.code === 'IPC_UNKNOWN_CHANNEL';
        },
      ),
      PROPERTY_PARAMS,
    );
    expect(calls.count).toBe(0);
  });
});
