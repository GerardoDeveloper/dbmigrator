// Pruebas adversariales del router IPC (001 T031, test-breaker): `dispatch` nunca lanza ni rechaza y rechaza todo
// nombre fuera del mapa sin citarlo, aunque el logger falle o el canal llegue con Unicode difícil.
import { describe, expect, it } from 'vitest';

import type { Logger } from '@application/ports/Logger';
import { createIpcRouter, type IpcHandlers } from '@main/ipc/router';
import { type IpcResponse } from '@shared/contracts/ipc';
import { ok } from '@shared/result';

import { RecordingLogger } from '../../../support/logger';
import { ignoreLogWrite } from '../../../support/ipc-handlers.ts';

const SECRET = 'hunter2-S3cr3t!';

const INFO: IpcResponse<'app:getInfo'> = {
  version: '0.1.0',
  os: { platform: 'linux', release: '6.8.0', arch: 'x64' },
  dataPaths: { userData: '/u', logs: '/l', temp: '/t' },
  secretsBackend: 'os_keystore',
};

/** Logger que lanza en cada nivel (disco lleno). */
class ThrowingLogger implements Logger {
  debug(): void {
    throw new Error(SECRET);
  }
  info(): void {
    throw new Error(SECRET);
  }
  warn(): void {
    throw new Error(SECRET);
  }
  error(): void {
    throw new Error(SECRET);
  }
}

/** Arma un router que cuenta las llamadas a su único handler. */
function build(logger: Logger = new RecordingLogger(), handler?: IpcHandlers['app:getInfo']) {
  const calls = { count: 0 };
  const handlers: IpcHandlers = {
    'app:getInfo': (request, signal) => {
      calls.count += 1;
      return handler ? handler(request, signal) : Promise.resolve(ok(INFO));
    },
    'log:write': ignoreLogWrite,
  };
  return { calls, router: createIpcRouter(handlers, logger) };
}

const live = (): AbortSignal => new AbortController().signal;

describe('router adversarial', () => {
  it('never rejects an unknown channel when the logger throws', async () => {
    // Entrada mínima: dispatch('x', {}, señal) con un logger cuyo warn lanza.
    const { router } = build(new ThrowingLogger());

    await expect(router.dispatch('x', {}, live())).resolves.toMatchObject({ ok: false });
  });

  it('never rejects an invalid request of a known channel when the logger throws', async () => {
    const { router } = build(new ThrowingLogger());

    await expect(router.dispatch('app:getInfo', { [SECRET]: 1 }, live())).resolves.toMatchObject({ ok: false });
  });

  it.each([
    ['__proto__'],
    ['constructor'],
    ['toString'],
    ['__defineGetter__'],
    ['\uFEFFapp:getInfo'],
    ['app:getInfo\u0000'],
    ['app\u200B:getInfo'],
    ['ａｐｐ:getInfo'],
    ['app:getInfo\u0301'],
    ['\u202Eofnite:ppa'],
    ['app:getInfo'.repeat(100_000)],
  ])('rejects the look-alike channel %#', async (name) => {
    const logger = new RecordingLogger();
    const { router, calls } = build(logger);
    const result = await router.dispatch(name, {}, live());

    expect(result).toStrictEqual({
      ok: false,
      error: { code: 'IPC_UNKNOWN_CHANNEL', message: 'Unknown IPC channel' },
    });
    expect(calls.count).toBe(0);
    expect(JSON.stringify(logger.entries)).not.toContain(name.slice(0, 20));
  });

  it.each([
    ['a String object', new String('app:getInfo')],
    ['an object with toString', { toString: () => 'app:getInfo' }],
    [
      'a Proxy that throws',
      new Proxy(
        {},
        {
          get: () => {
            throw new Error(SECRET);
          },
        },
      ),
    ],
    ['a symbol', Symbol('app:getInfo')],
    ['a bigint', 1n],
  ])('rejects %s as channel without calling toString', async (_case, channel) => {
    const { router, calls } = build();
    const result = await router.dispatch(channel, {}, live());

    expect(result).toMatchObject({ ok: false, error: { code: 'IPC_UNKNOWN_CHANNEL' } });
    expect(calls.count).toBe(0);
  });

  it('does not call the handler when the signal is already aborted', async () => {
    const controller = new AbortController();
    controller.abort(SECRET);
    const { router, calls } = build();
    const result = await router.dispatch('app:getInfo', {}, controller.signal);

    expect(result).toMatchObject({ ok: false, error: { code: 'IPC_ABORTED' } });
    expect(calls.count).toBe(0);
  });

  it('answers aborted for a handler that ignores the signal and never settles', async () => {
    const controller = new AbortController();
    const { router } = build(new RecordingLogger(), () => new Promise(() => undefined));
    const pending = router.dispatch('app:getInfo', {}, controller.signal);
    controller.abort();

    await expect(pending).resolves.toMatchObject({ ok: false, error: { code: 'IPC_ABORTED' } });
  });

  it('rejects a raw bigint inside the response without leaking it', async () => {
    const bad = { ...INFO, version: 2n ** 64n } as unknown as IpcResponse<'app:getInfo'>;
    const { router } = build(new RecordingLogger(), () => Promise.resolve(ok(bad)));
    const result = await router.dispatch('app:getInfo', {}, live());

    expect(result).toMatchObject({ ok: false, error: { code: 'IPC_INVALID_RESPONSE' } });
    expect(() => JSON.stringify(result)).not.toThrow();
  });

  it('is idempotent: the same call twice gives the same answer', async () => {
    const { router } = build();
    const first = await router.dispatch('app:getInfo', {}, live());
    const second = await router.dispatch('app:getInfo', {}, live());

    expect(second).toStrictEqual(first);
  });
});
