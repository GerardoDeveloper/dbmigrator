// Envoltorio de todo handler IPC de `core` (001 T031, §12.1 ajustado por NC-012.5): valida el pedido y la respuesta con
// el contrato de `shared/contracts/ipc.ts`, corta con la `AbortSignal` y traduce todo a `IpcResult`. Nunca lanza ni
// rechaza. Hacia el renderer solo sale un código de la lista cerrada, su mensaje fijo y una ruta de campos declarados:
// nada del payload (puede traer una contraseña), de Zod, de una excepción ni del mensaje que arme un handler. El
// origen del pedido lo valida el relay del shell, no esto (NC-012.5).
import { z } from 'zod';

import type { Logger } from '@application/ports/Logger';
import { ABORTED, raceAbort } from '@lib/abort';
import type { Result } from '@shared/result';
import {
  IPC_ERROR_CODES,
  IPC_ERROR_MESSAGES,
  isIpcErrorCode,
  type IpcErrorCode,
  type IpcHandlerError,
  type IpcResult,
} from '@shared/contracts/ipc';

import { declaredPath, pathSegments } from './declaredPath';
import { isolateLogger } from './isolatedLogger';

export interface IpcContractEntry<Req extends z.ZodType, Res extends z.ZodType> {
  readonly request: Req;
  readonly response: Res;
}

export type IpcHandler<Req, Res> = (request: Req, signal: AbortSignal) => Promise<Result<Res, IpcHandlerError>>;

export type SafeIpcHandler<Res> = (payload: unknown, signal: AbortSignal) => Promise<IpcResult<Res>>;

type Failure = Extract<IpcResult<never>, { ok: false }>;

// Resultado de validar un valor de afuera: el dato parseado, o la ruta declarada del primer problema si la hay.
type Parsed<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly fieldPath?: string };

export function ipcFailure(code: IpcErrorCode, fieldPath?: string): Failure {
  const message = IPC_ERROR_MESSAGES[code];
  return { ok: false, error: fieldPath === undefined ? { code, message } : { code, message, fieldPath } };
}

export function safeHandler<Req extends z.ZodType, Res extends z.ZodType>(
  contract: IpcContractEntry<Req, Res>,
  handler: IpcHandler<z.output<Req>, z.output<Res>>,
  logger: Logger,
): SafeIpcHandler<z.output<Res>> {
  const log = isolateLogger(logger);
  return async (payload, signal) => {
    try {
      return await run(contract, handler, { payload, signal, log });
    } catch {
      // Un handler que lanza, o una señal o un resultado hostil: se registra sin el error, que puede citar el payload.
      log.error('ipc handler threw');
      return ipcFailure(IPC_ERROR_CODES.internal);
    }
  };
}

interface Call {
  readonly payload: unknown;
  readonly signal: AbortSignal;
  readonly log: Logger;
}

async function run<Req extends z.ZodType, Res extends z.ZodType>(
  contract: IpcContractEntry<Req, Res>,
  handler: IpcHandler<z.output<Req>, z.output<Res>>,
  call: Call,
): Promise<IpcResult<z.output<Res>>> {
  if (call.signal.aborted) return ipcFailure(IPC_ERROR_CODES.aborted);
  const request = parse(contract.request, call.payload);
  if (!request.ok) {
    call.log.warn('ipc request rejected');
    return ipcFailure(IPC_ERROR_CODES.invalidRequest, request.fieldPath);
  }
  const outcome = await raceAbort(invoke(handler, request.value, call.signal), call.signal);
  if (outcome === ABORTED) return ipcFailure(IPC_ERROR_CODES.aborted);
  return settle(contract, outcome, call.log);
}

function invoke<Req, Res>(handler: IpcHandler<Req, Res>, request: Req, signal: AbortSignal): Promise<unknown> {
  // `new Promise` vuelve rechazo un `throw` sincrónico y promesa un valor que no lo es: el handler puede eludir su tipo.
  return new Promise((resolve) => {
    resolve(handler(request, signal));
  });
}

function settle<Req extends z.ZodType, Res extends z.ZodType>(
  contract: IpcContractEntry<Req, Res>,
  outcome: unknown,
  log: Logger,
): IpcResult<z.output<Res>> {
  // Cada propiedad se lee una sola vez: un getter no puede validar un valor y entregar otro.
  const ok: unknown = isObject(outcome) ? Reflect.get(outcome, 'ok') : undefined;
  if (ok === false && isObject(outcome)) return handlerFailure(contract.request, Reflect.get(outcome, 'error'), log);
  if (ok !== true || !isObject(outcome)) {
    log.error('ipc handler result malformed');
    return ipcFailure(IPC_ERROR_CODES.internal);
  }
  const response = parse(contract.response, Reflect.get(outcome, 'value'));
  if (response.ok) return { ok: true, data: response.value };
  log.error('ipc response rejected');
  return ipcFailure(IPC_ERROR_CODES.invalidResponse);
}

function handlerFailure(request: z.core.$ZodType, error: unknown, log: Logger): Failure {
  // Del error del handler solo se toman el código, si es de la lista, y la ruta, filtrada contra el pedido.
  const code: unknown = isObject(error) ? Reflect.get(error, 'code') : undefined;
  if (!isObject(error) || !isIpcErrorCode(code)) {
    log.error('ipc handler error rejected');
    return ipcFailure(IPC_ERROR_CODES.internal);
  }
  const rawPath: unknown = Reflect.get(error, 'fieldPath');
  return ipcFailure(code, typeof rawPath === 'string' ? declaredPath(request, pathSegments(rawPath)) : undefined);
}

/** Complejidad: la de `safeParse`, O(n) en tiempo; n = tamaño del valor recorrido por el esquema. */
function parse<S extends z.ZodType>(schema: S, value: unknown): Parsed<z.output<S>> {
  try {
    const parsed = schema.safeParse(value);
    if (parsed.success) return { ok: true, value: parsed.data };
    const fieldPath = declaredPath(schema, parsed.error.issues[0]?.path ?? []);
    return fieldPath === undefined ? { ok: false } : { ok: false, fieldPath };
  } catch {
    // Un getter o una trampa de Proxy que lanza dentro del valor: es un valor inválido, sin ruta ni mensaje.
    return { ok: false };
  }
}

function isObject(value: unknown): value is object {
  return (typeof value === 'object' && value !== null) || typeof value === 'function';
}
