// Pruebas adversariales del safeHandler (001 T029, test-breaker): buscan cómo el envoltorio lanza, rechaza o filtra un
// dato del payload. El contrato: nunca lanza, siempre devuelve un IpcResult bien formado, y ni el error ni el log citan
// valores del payload, claves que son datos, mensajes de excepciones ni pila.
import { getEventListeners } from 'node:events';

import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import type { Logger } from '@application/ports/Logger';
import { safeHandler, type IpcHandler } from '@main/ipc/safeHandler';
import { IPC_ERROR_CODES, type IpcHandlerError } from '@shared/contracts/ipc';
import { err, ok } from '@shared/result';

import { RecordingLogger } from '../../../support/logger';

const SECRET = 'hunter2-S3cr3t!';

const Contract = {
  request: z.strictObject({
    name: z.string().min(1),
    password: z.string().min(1).optional(),
    extras: z.record(z.string(), z.array(z.number())).optional(),
    items: z.array(z.strictObject({ label: z.string().max(3) })).optional(),
  }),
  response: z.strictObject({ greeting: z.string() }),
};

type Request = z.output<typeof Contract.request>;
type Response = z.output<typeof Contract.response>;

// Forma que todo resultado tiene que cumplir para cruzar al renderer.
const WellFormed = z.union([
  z.strictObject({ ok: z.literal(true), data: z.unknown() }),
  z.strictObject({
    ok: z.literal(false),
    error: z.strictObject({ code: z.string(), message: z.string(), fieldPath: z.string().optional() }),
  }),
]);

const GREET: IpcHandler<Request, Response> = (request) => Promise.resolve(ok({ greeting: `hola ${request.name}` }));

/** Logger cuyo cada nivel lanza, como un adaptador con el disco lleno. */
class ThrowingLogger implements Logger {
  debug(): void {
    throw new Error(`disk full ${SECRET}`);
  }
  info(): void {
    throw new Error(`disk full ${SECRET}`);
  }
  warn(): void {
    throw new Error(`disk full ${SECRET}`);
  }
  error(): void {
    throw new Error(`disk full ${SECRET}`);
  }
}

const live = (): AbortSignal => new AbortController().signal;

/** Corre el handler envuelto y devuelve el resultado, lo registrado y ambos serializados. */
async function call(payload: unknown, handler: IpcHandler<Request, Response> = GREET, signal = live()) {
  const logger = new RecordingLogger();
  const result = await safeHandler(Contract, handler, logger)(payload, signal);
  return { result, logger, serialized: JSON.stringify({ result, entries: logger.entries }) };
}

describe('safeHandler adversarial: dependencias que fallan', () => {
  it('never rejects when the logger throws on a rejected request', async () => {
    // Entrada mínima: pedido inválido + logger que lanza en warn (y en error, dentro del catch).
    const wrapped = safeHandler(Contract, GREET, new ThrowingLogger());

    await expect(wrapped({ name: 1 }, live())).resolves.toMatchObject({ ok: false });
  });

  it('never rejects when the logger throws on a rejected response', async () => {
    const bad: IpcHandler<Request, Response> = () => Promise.resolve(ok({ greeting: 1 } as unknown as Response));
    const wrapped = safeHandler(Contract, bad, new ThrowingLogger());

    await expect(wrapped({ name: 'ada' }, live())).resolves.toMatchObject({ ok: false });
  });

  it('never rejects when the logger throws after the handler threw', async () => {
    const thrower: IpcHandler<Request, Response> = () => Promise.reject(new Error(SECRET));
    const wrapped = safeHandler(Contract, thrower, new ThrowingLogger());

    await expect(wrapped({ name: 'ada' }, live())).resolves.toMatchObject({ ok: false });
  });

  it.each([
    ['a string', SECRET],
    ['undefined', undefined],
    ['null', null],
    ['an object with a stack', { stack: SECRET, message: SECRET }],
    ['a symbol', Symbol(SECRET)],
  ])('maps a handler that rejects with %s to IPC_INTERNAL without echo', async (_case, reason) => {
    const { result, serialized } = await call({ name: 'ada' }, () => Promise.reject(reason as Error));

    expect(result).toStrictEqual({ ok: false, error: { code: IPC_ERROR_CODES.internal, message: 'Internal error' } });
    expect(serialized).not.toContain(SECRET);
  });

  it('maps a handler that throws synchronously to IPC_INTERNAL', async () => {
    const { result, serialized } = await call({ name: 'ada' }, () => {
      throw new Error(SECRET);
    });

    expect(result).toMatchObject({ ok: false, error: { code: IPC_ERROR_CODES.internal } });
    expect(serialized).not.toContain(SECRET);
  });

  it('returns a well-formed result when the handler returns a non-promise', async () => {
    // Fuera del tipo, pero el renderer igual tiene que recibir un IpcResult.
    const sync = (() => ok({ greeting: 'hola' })) as unknown as IpcHandler<Request, Response>;
    const { result } = await call({ name: 'ada' }, sync);

    expect(WellFormed.safeParse(result).success).toBe(true);
  });

  it.each([
    ['undefined', undefined],
    ['null', null],
    ['a bare value', { greeting: 'hola' }],
  ])('maps a handler that resolves to %s to a well-formed failure', async (_case, value) => {
    const odd = (() => Promise.resolve(value)) as unknown as IpcHandler<Request, Response>;
    const { result } = await call({ name: 'ada' }, odd);

    expect(result.ok).toBe(false);
    expect(WellFormed.safeParse(result).success).toBe(true);
  });
});

describe('safeHandler adversarial: payload hostil', () => {
  it('does not reject on a payload whose getter throws', async () => {
    const payload = {
      get name(): string {
        throw new Error(SECRET);
      },
    };
    const { result, serialized } = await call(payload);

    expect(result.ok).toBe(false);
    expect(serialized).not.toContain(SECRET);
  });

  it('does not reject on a Proxy payload whose traps throw', async () => {
    const payload = new Proxy(
      {},
      {
        ownKeys: () => {
          throw new Error(SECRET);
        },
        get: () => {
          throw new Error(SECRET);
        },
        getOwnPropertyDescriptor: () => {
          throw new Error(SECRET);
        },
      },
    );
    const { result, serialized } = await call(payload);

    expect(result.ok).toBe(false);
    expect(serialized).not.toContain(SECRET);
  });

  it('hands the handler a copy: mutating the payload afterwards changes nothing', async () => {
    const payload: { name: string } = { name: 'ada' };
    let seen: Request | undefined;
    await call(payload, (request) => {
      payload.name = SECRET;
      seen = request;
      return GREET(request, live());
    });

    expect(seen?.name).toBe('ada');
  });

  it('validates the value it hands over, not a getter read twice', async () => {
    // Un getter que da un valor válido la primera vez y otro inválido después (TOCTOU).
    let reads = 0;
    const payload = {
      get name(): unknown {
        reads += 1;
        return reads === 1 ? 'ada' : 42;
      },
    };
    let seen: unknown;
    await call(payload, (request) => {
      seen = request.name;
      return GREET(request, live());
    });

    expect(seen).toBe('ada');
  });

  it('cuts the field path at a record key even under an array index', async () => {
    const { result, serialized } = await call({ name: 'ada', extras: { [SECRET]: [1, 'x'] } });

    expect(result).toMatchObject({ ok: false, error: { code: IPC_ERROR_CODES.invalidRequest, fieldPath: 'extras' } });
    expect(serialized).not.toContain(SECRET);
  });

  it('keeps an array index but not the unknown key inside the item', async () => {
    const { result, serialized } = await call({ name: 'ada', items: [{ label: 'ok' }, { label: 'ok', [SECRET]: 1 }] });

    expect(result.ok).toBe(false);
    expect(serialized).not.toContain(SECRET);
  });

  it('never echoes an unknown top-level key that is itself the secret', async () => {
    const { serialized } = await call({ name: 'ada', [SECRET]: SECRET });

    expect(serialized).not.toContain(SECRET);
  });

  it('survives a hugely nested payload without leaking', async () => {
    // Profundidad grande bajo una clave desconocida: no hace falta recorrerla para rechazarla.
    let deep: unknown = SECRET;
    for (let level = 0; level < 10_000; level += 1) deep = { child: deep };
    const { result, serialized } = await call({ name: 'ada', items: [deep] });

    expect(result.ok).toBe(false);
    expect(serialized).not.toContain(SECRET);
  });
});

describe('safeHandler adversarial: respuesta hostil', () => {
  it('never lets an inherited toJSON reach the renderer', async () => {
    const response = Object.assign(Object.create({ toJSON: () => ({ leaked: SECRET }) }) as object, {
      greeting: 'hola',
    });
    const handler = (() => Promise.resolve(ok(response))) as unknown as IpcHandler<Request, Response>;
    const { result, serialized } = await call({ name: 'ada' }, handler);

    // Vale devolver una copia plana o rechazarla; no vale que el toJSON heredado viaje.
    expect(WellFormed.safeParse(result).success).toBe(true);
    expect(serialized).not.toContain(SECRET);
  });

  it('does not reject on a response whose getter throws', async () => {
    const response = {
      get greeting(): string {
        throw new Error(SECRET);
      },
    };
    const { result, serialized } = await call({ name: 'ada' }, () => Promise.resolve(ok(response)));

    expect(result.ok).toBe(false);
    expect(serialized).not.toContain(SECRET);
  });

  it('rejects a response with an own __proto__ key', async () => {
    const response = JSON.parse(`{"greeting":"hola","__proto__":{"secret":"${SECRET}"}}`) as Response;
    const { result, serialized } = await call({ name: 'ada' }, () => Promise.resolve(ok(response)));

    expect(result.ok).toBe(false);
    expect(serialized).not.toContain(SECRET);
  });
});

describe('safeHandler adversarial: error esperado del handler', () => {
  /** Handler que devuelve el error dado, saltando los tipos. */
  const failing =
    (error: unknown): IpcHandler<Request, Response> =>
    () =>
      Promise.resolve(err(error as IpcHandlerError));

  it.each([
    ['a non-string code', { code: { secret: SECRET }, message: 'm' }],
    ['a numeric code', { code: 7, message: 'm' }],
    ['a missing message', { code: 'X' }],
    ['a non-string fieldPath', { code: 'X', message: 'm', fieldPath: { secret: SECRET } }],
    ['a null error', null],
  ])('returns a well-formed error when the handler error has %s', async (_case, error) => {
    const { result, serialized } = await call({ name: 'ada' }, failing(error));

    expect(WellFormed.safeParse(result).success).toBe(true);
    expect(serialized).not.toContain(SECRET);
  });

  it('does not reject when reading the handler error throws', async () => {
    const error = {
      get code(): string {
        throw new Error(SECRET);
      },
    };
    const { result, serialized } = await call({ name: 'ada' }, failing(error));

    expect(result.ok).toBe(false);
    expect(serialized).not.toContain(SECRET);
  });

  it('does not forward a handler error message that quotes the payload', async () => {
    // El handler arma el mensaje con lo que recibió (o con `e.message` de un driver): no tiene que llegar al renderer.
    const quoting: IpcHandler<Request, Response> = (request) =>
      Promise.resolve(
        err({ code: IPC_ERROR_CODES.invalidRequest, message: `bad password ${request.password ?? ''}` } as IpcHandlerError),
      );
    const { serialized } = await call({ name: 'ada', password: SECRET }, quoting);

    expect(serialized).not.toContain(SECRET);
  });

  it('does not forward a handler fieldPath that is a record key (user data)', async () => {
    const quoting: IpcHandler<Request, Response> = () =>
      Promise.resolve(err({ code: IPC_ERROR_CODES.invalidRequest, fieldPath: `extras.${SECRET}` }));
    const { serialized } = await call({ name: 'ada' }, quoting);

    expect(serialized).not.toContain(SECRET);
  });
});

describe('safeHandler adversarial: cancelación', () => {
  it('reports aborted, not the late rejection, for a handler that ignores the signal', async () => {
    const controller = new AbortController();
    let rejectLate: (reason: unknown) => void = () => undefined;
    const ignoring: IpcHandler<Request, Response> = () =>
      new Promise((_resolve, reject) => {
        rejectLate = reject;
      });
    const pending = call({ name: 'ada' }, ignoring, controller.signal);
    await Promise.resolve();
    controller.abort(new Error(SECRET));
    const { result, serialized } = await pending;
    rejectLate(new Error(SECRET));
    await Promise.resolve();

    expect(result).toMatchObject({ ok: false, error: { code: IPC_ERROR_CODES.aborted } });
    expect(serialized).not.toContain(SECRET);
  });

  it('reports aborted when the signal aborts while the handler is resolving', async () => {
    const controller = new AbortController();
    const racing: IpcHandler<Request, Response> = () => {
      controller.abort();
      return GREET({ name: 'ada' }, controller.signal);
    };
    const { result } = await call({ name: 'ada' }, racing, controller.signal);

    // Cualquiera de los dos es válido; lo que no vale es lanzar o devolver algo malformado.
    expect(WellFormed.safeParse(result).success).toBe(true);
  });

  /** Corre `n` pedidos sobre una señal de vida larga contando los listeners que se agregan y se quitan. */
  async function listenerOps(n: number) {
    const signal = live();
    const counts = { added: 0, removed: 0 };
    const add = signal.addEventListener.bind(signal);
    const remove = signal.removeEventListener.bind(signal);
    signal.addEventListener = (...args: Parameters<AbortSignal['addEventListener']>) => {
      counts.added += 1;
      add(...args);
    };
    signal.removeEventListener = (...args: Parameters<AbortSignal['removeEventListener']>) => {
      counts.removed += 1;
      remove(...args);
    };
    const wrapped = safeHandler(Contract, GREET, new RecordingLogger());
    for (let index = 0; index < n; index += 1) await wrapped({ name: 'ada' }, signal);
    return { ...counts, left: getEventListeners(signal, 'abort').length };
  }

  it('leaves no abort listener behind and grows linearly (N and 10·N)', async () => {
    const small = await listenerOps(100);
    const large = await listenerOps(1000);

    expect(small.left).toBe(0);
    expect(large.left).toBe(0);
    expect(large.added).toBe(small.added * 10);
    expect(large.removed).toBe(large.added);
  });
});
