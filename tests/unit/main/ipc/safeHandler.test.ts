// safeHandler (001 T029, §12.1 ajustado por NC-012.5): valida pedido y respuesta, corta con la AbortSignal y nunca
// devuelve al renderer un stack trace, un mensaje de Zod ni un fragmento del payload (puede traer una contraseña).
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { isolateLogger } from '@main/ipc/isolatedLogger';
import { guardHandler, ipcFailure, safeHandler, type IpcHandler } from '@main/ipc/safeHandler';
import { BigIntString, type IpcHandlerError } from '@shared/contracts/ipc';
import { err, ok } from '@shared/result';

import { RecordingLogger } from '../../../support/logger';
import { PROPERTY_PARAMS } from '../../../support/property';

const SECRET = 'hunter2-S3cr3t!';
const UNDECLARED_FIELD = 'hunter2_as_field';

const Contract = {
  request: z.strictObject({
    name: z.string().min(1),
    password: z.string().min(1).optional(),
    tls: z.strictObject({ mode: z.enum(['require', 'verify-full']) }).optional(),
    tags: z.array(z.strictObject({ label: z.string().max(3) })).default([]),
    extras: z.record(z.string(), z.number()).optional(),
  }),
  response: z.strictObject({ greeting: z.string(), rows: BigIntString }),
};

type Request = z.output<typeof Contract.request>;
type Response = z.output<typeof Contract.response>;

const GREET: IpcHandler<Request, Response> = (request) =>
  Promise.resolve(ok({ greeting: `hola ${request.name}`, rows: '9007199254740993' }));

/** Corre el handler envuelto con un logger nuevo y devuelve el resultado y lo registrado. */
async function call(payload: unknown, handler = GREET, signal = new AbortController().signal) {
  const logger = new RecordingLogger();
  const result = await safeHandler(Contract, handler, logger)(payload, signal);
  return { result, logger, serialized: JSON.stringify({ result, entries: logger.entries }) };
}

describe('safeHandler', () => {
  it('returns the validated response, a bigint string above 2^53 included', async () => {
    const { result } = await call({ name: 'ada' });

    expect(result).toStrictEqual({ ok: true, data: { greeting: 'hola ada', rows: '9007199254740993' } });
  });

  it('passes the parsed request (defaults applied) and the signal to the handler', async () => {
    const seen: { request?: Request; signal?: AbortSignal } = {};
    const controller = new AbortController();
    await call(
      { name: 'ada' },
      (request, signal) => {
        seen.request = request;
        seen.signal = signal;
        return GREET(request, signal);
      },
      controller.signal,
    );

    expect(seen.request).toStrictEqual({ name: 'ada', tags: [] });
    expect(seen.signal).toBe(controller.signal);
  });

  it.each<[string, unknown, string | undefined]>([
    ['a missing payload', undefined, undefined],
    ['a non-object payload', 'ada', undefined],
    ['a wrong type', { name: 7 }, 'name'],
    ['a bad enum value', { name: 'a', tls: { mode: 'disable' } }, 'tls.mode'],
    ['a bad array element', { name: 'a', tags: [{ label: 'long' }] }, 'tags.0.label'],
  ])('rejects %s with IPC_INVALID_REQUEST and the declared field path', async (_case, payload, fieldPath) => {
    const { result } = await call(payload);

    expect(result).toStrictEqual(ipcFailure('IPC_INVALID_REQUEST', fieldPath));
  });

  it('never echoes a value, an unknown key or a stack trace', async () => {
    const { serialized, result } = await call({ name: '', password: SECRET, [UNDECLARED_FIELD]: SECRET });

    expect(result.ok).toBe(false);
    expect(serialized).not.toContain('hunter2');
    expect(serialized).not.toMatch(/stack|ZodError|at .+\.ts/u);
  });

  it('cuts the field path at a record key, which is user data', async () => {
    const { result, serialized } = await call({ name: 'a', extras: { [UNDECLARED_FIELD]: 'not a number' } });

    expect(result).toStrictEqual(ipcFailure('IPC_INVALID_REQUEST', 'extras'));
    expect(serialized).not.toContain('hunter2');
  });

  it('rejects a __proto__ key in a JSON payload', async () => {
    const payload: unknown = JSON.parse('{"name":"a","__proto__":{"polluted":true}}');
    const { result } = await call(payload);

    expect(result).toStrictEqual(ipcFailure('IPC_INVALID_REQUEST'));
    expect(Object.prototype).not.toHaveProperty('polluted');
  });

  it('never leaks the payload for any invalid string (property)', async () => {
    await fc.assert(
      fc.property(
        fc.string().map((suffix) => `${SECRET}${suffix}`),
        async (value) => {
          const { result, serialized } = await call({ name: 1, password: value, [value]: value });
          return !result.ok && !serialized.includes('hunter2');
        },
      ),
      PROPERTY_PARAMS,
    );
  });

  it('rejects a response that breaks the contract and does not return it', async () => {
    const handler = (() => Promise.resolve(ok({ greeting: SECRET, rows: 9007199254740993n }))) as unknown as IpcHandler<
      Request,
      Response
    >;
    const { result, logger, serialized } = await call({ name: 'a' }, handler);

    expect(result).toStrictEqual(ipcFailure('IPC_INVALID_RESPONSE'));
    expect(logger.entries).toStrictEqual([{ level: 'error', msg: 'ipc response rejected', fields: undefined }]);
    expect(serialized).not.toContain('hunter2');
  });

  it('rejects a response with an extra field, such as a secret', async () => {
    const handler = (() =>
      Promise.resolve(ok({ greeting: 'x', rows: '1', password: SECRET }))) as unknown as IpcHandler<Request, Response>;
    const { result } = await call({ name: 'a' }, handler);

    expect(result).toStrictEqual(ipcFailure('IPC_INVALID_RESPONSE'));
  });

  it('maps an expected error to its fixed message, keeping a declared field path and dropping extra fields', async () => {
    // Un handler que se salta el tipo y agrega `message` y `cause`: ninguno de los dos llega al renderer.
    const failure = {
      code: 'IPC_INVALID_REQUEST',
      fieldPath: 'tls.mode',
      message: SECRET,
      cause: SECRET,
    } as IpcHandlerError;
    const { result, serialized } = await call({ name: 'a' }, () => Promise.resolve(err(failure)));

    expect(result).toStrictEqual(ipcFailure('IPC_INVALID_REQUEST', 'tls.mode'));
    expect(serialized).not.toContain('hunter2');
  });

  it('maps an expected error without field path to its code and fixed message', async () => {
    const { result } = await call({ name: 'a' }, () => Promise.resolve(err({ code: 'IPC_ABORTED' })));

    expect(result).toStrictEqual({ ok: false, error: { code: 'IPC_ABORTED', message: 'IPC request aborted' } });
  });

  it.each(['PLAN_CHANGED', 'ipc_internal', 'toString', '__proto__', ''])(
    'turns the code %j, outside the closed list, into IPC_INTERNAL',
    async (code) => {
      const { result, logger } = await call({ name: 'a' }, () =>
        Promise.resolve(err({ code } as unknown as IpcHandlerError)),
      );

      expect(result).toStrictEqual(ipcFailure('IPC_INTERNAL'));
      expect(logger.entries).toStrictEqual([{ level: 'error', msg: 'ipc handler error rejected', fields: undefined }]);
    },
  );

  it.each<[string, string, string | undefined]>([
    ['a declared nested path', 'tls.mode', 'tls.mode'],
    ['an array index', 'tags.0.label', 'tags.0.label'],
    ['a record key, cut at the record', `extras.${UNDECLARED_FIELD}`, 'extras'],
    ['an unknown key, omitted', UNDECLARED_FIELD, undefined],
    ['an index on an object, cut there', 'tls.0', 'tls'],
    ['a non-canonical index, cut at the array', 'tags.01.label', 'tags'],
  ])('filters a handler field path with %s', async (_case, fieldPath, expected) => {
    const failure: IpcHandlerError = { code: 'IPC_INVALID_REQUEST', fieldPath };
    const { result, serialized } = await call({ name: 'a' }, () => Promise.resolve(err(failure)));

    expect(result).toStrictEqual(ipcFailure('IPC_INVALID_REQUEST', expected));
    expect(serialized).not.toContain('hunter2');
  });

  it.each<[string, IpcHandler<Request, Response>]>([
    ['rejects', () => Promise.reject(new Error(SECRET))],
    [
      'throws synchronously',
      () => {
        throw new Error(SECRET);
      },
    ],
  ])('turns a handler that %s into IPC_INTERNAL without its message', async (_case, handler) => {
    const { result, logger, serialized } = await call({ name: 'a' }, handler);

    expect(result).toStrictEqual(ipcFailure('IPC_INTERNAL'));
    expect(logger.entries).toStrictEqual([{ level: 'error', msg: 'ipc handler threw', fields: undefined }]);
    expect(serialized).not.toContain('hunter2');
  });

  it('does not call the handler when the signal is already aborted', async () => {
    let called = false;
    const { result } = await call(
      { name: 'a' },
      (request, signal) => {
        called = true;
        return GREET(request, signal);
      },
      AbortSignal.abort(),
    );

    expect(result).toStrictEqual(ipcFailure('IPC_ABORTED'));
    expect(called).toBe(false);
  });

  it('stops waiting for a hung handler when the signal aborts', async () => {
    const controller = new AbortController();
    const pending = call({ name: 'a' }, () => new Promise(() => undefined), controller.signal);
    controller.abort();

    expect((await pending).result).toStrictEqual(ipcFailure('IPC_ABORTED'));
  });

  it('logs a rejected request without fields', async () => {
    const { logger } = await call({ name: SECRET.length });

    expect(logger.entries).toStrictEqual([{ level: 'warn', msg: 'ipc request rejected', fields: undefined }]);
  });
});

describe('guardHandler', () => {
  it('answers like safeHandler and writes to the already isolated logger it receives', async () => {
    const logger = new RecordingLogger();
    const wrapped = guardHandler(Contract, GREET, isolateLogger(logger));

    expect(await wrapped({ name: 'ada' }, new AbortController().signal)).toStrictEqual({
      ok: true,
      data: { greeting: 'hola ada', rows: '9007199254740993' },
    });
    expect(await wrapped({ name: 1 }, new AbortController().signal)).toStrictEqual(
      ipcFailure('IPC_INVALID_REQUEST', 'name'),
    );
    expect(logger.entries).toStrictEqual([{ level: 'warn', msg: 'ipc request rejected', fields: undefined }]);
  });
});
