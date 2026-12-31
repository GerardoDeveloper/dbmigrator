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
  IPC_ERROR_MESSAGES,
  isIpcErrorCode,
  type IpcErrorCode,
  type IpcHandlerError,
  type IpcResult,
} from '@shared/contracts/ipc';

import { declaredPath, pathSegments } from './declaredPath';
import { isolateLogger } from './isolatedLogger';

/**
 * Par de esquemas de un canal: valida el pedido que entra y la respuesta que sale.
 *
 * @typeParam Req - Esquema Zod del pedido.
 * @typeParam Res - Esquema Zod de la respuesta.
 */
export interface IpcContractEntry<Req extends z.ZodType, Res extends z.ZodType> {
  readonly request: Req;
  readonly response: Res;
}

/**
 * Handler de dominio de un canal. Recibe el pedido ya validado y la señal de cancelación.
 *
 * Devuelve un `Result` con el dato o con un `IpcHandlerError`. Si rechaza o lanza, el borde responde `IPC_INTERNAL`
 * sin reenviar el error.
 * Porqué: el handler no conoce el formato del renderer; solo el borde arma la respuesta.
 *
 * @typeParam Req - Pedido ya validado.
 * @typeParam Res - Dato de éxito.
 */
export type IpcHandler<Req, Res> = (request: Req, signal: AbortSignal) => Promise<Result<Res, IpcHandlerError>>;

/**
 * Handler ya envuelto por `safeHandler`: recibe el payload sin validar y nunca rechaza.
 *
 * @typeParam Res - Dato de éxito de la respuesta.
 */
export type SafeIpcHandler<Res> = (payload: unknown, signal: AbortSignal) => Promise<IpcResult<Res>>;

type Failure = Extract<IpcResult<never>, { ok: false }>;

// Resultado de validar un valor de afuera: el dato parseado, o la ruta declarada del primer problema si la hay.
type Parsed<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly fieldPath?: string };

/**
 * Arma el resultado de error del IPC con el mensaje fijo del código.
 *
 * Porqué: el mensaje sale siempre de `IPC_ERROR_MESSAGES`; ningún llamador puede pasar texto propio.
 *
 * Efectos: ninguno.
 *
 * @param code - Código de la lista cerrada.
 * @param fieldPath - Ruta del campo, ya filtrada por `declaredPath`. Si se omite, el error no lleva ruta.
 * @returns Resultado con `ok: false`, el código, su mensaje fijo y la ruta si se pasó.
 */
export function ipcFailure(code: IpcErrorCode, fieldPath?: string): Failure {
  const message = IPC_ERROR_MESSAGES[code];
  return { ok: false, error: fieldPath === undefined ? { code, message } : { code, message, fieldPath } };
}

/**
 * Envuelve un handler con la validación de pedido y de respuesta, el corte por señal y la traducción a `IpcResult`.
 *
 * El handler devuelto nunca lanza ni rechaza. Si el handler, la señal o el resultado son hostiles (lanza, un getter
 * falla, la forma no es la esperada), responde `IPC_INTERNAL` y registra un aviso sin el error, que puede citar el
 * payload.
 *
 * Porqué: el borde es la única frontera entre el renderer y el dominio. El origen del pedido no se valida acá: lo valida
 * el relay del shell (NC-012.5). Es la entrada para un llamador suelto; el router, que ya aisló su logger, usa
 * `guardHandler` para no aislarlo dos veces.
 *
 * Efectos: escribe avisos en el logger aislado (`isolateLogger`). No hace E/S propia ni guarda estado entre llamadas.
 *
 * @typeParam Req - Esquema Zod del pedido.
 * @typeParam Res - Esquema Zod de la respuesta.
 * @param contract - Esquemas de pedido y de respuesta del canal.
 * @param handler - Handler de dominio del canal.
 * @param logger - Logger del borde; se aísla antes de usarse, así un fallo de registro no cambia la respuesta.
 * @returns Handler que recibe el payload sin validar y devuelve siempre un `IpcResult`.
 */
export function safeHandler<Req extends z.ZodType, Res extends z.ZodType>(
  contract: IpcContractEntry<Req, Res>,
  handler: IpcHandler<z.output<Req>, z.output<Res>>,
  logger: Logger,
): SafeIpcHandler<z.output<Res>> {
  return guardHandler(contract, handler, isolateLogger(logger));
}

/**
 * Igual que `safeHandler`, pero con un logger que el llamador ya aisló con `isolateLogger`.
 *
 * Contrato: `log` no lanza. Si lanzara, el aviso del `catch` podría hacer rechazar al handler devuelto.
 * Porqué: el router aísla su logger una sola vez y lo comparte entre sus canales y su propio aviso.
 *
 * Efectos: escribe avisos en `log`. No hace E/S propia ni guarda estado entre llamadas.
 *
 * @typeParam Req - Esquema Zod del pedido.
 * @typeParam Res - Esquema Zod de la respuesta.
 * @param contract - Esquemas de pedido y de respuesta del canal.
 * @param handler - Handler de dominio del canal.
 * @param log - Logger ya aislado.
 * @returns Handler que recibe el payload sin validar y devuelve siempre un `IpcResult`.
 */
export function guardHandler<Req extends z.ZodType, Res extends z.ZodType>(
  contract: IpcContractEntry<Req, Res>,
  handler: IpcHandler<z.output<Req>, z.output<Res>>,
  log: Logger,
): SafeIpcHandler<z.output<Res>> {
  return async (payload, signal) => {
    try {
      return await run(contract, handler, { payload, signal, log });
    } catch {
      // Un handler que lanza, o una señal o un resultado hostil: se registra sin el error, que puede citar el payload.
      log.error('ipc handler threw');
      return ipcFailure('IPC_INTERNAL');
    }
  };
}

/**
 * Datos de una llamada IPC ya recibida: payload sin validar, señal de cancelación y logger aislado.
 */
interface Call {
  readonly payload: unknown;
  readonly signal: AbortSignal;
  readonly log: Logger;
}

/**
 * Ejecuta una llamada: valida el pedido, corre el handler con la señal y valida la respuesta.
 *
 * Si la señal ya está cancelada, no valida ni llama al handler y responde `IPC_ABORTED`. Si se cancela durante la
 * espera, también responde `IPC_ABORTED`. El handler no se interrumpe solo: `raceAbort` deja de esperarlo, y recibe la
 * misma señal para cortar su trabajo.
 *
 * Porqué: el pedido se valida antes de tocar el handler, así un payload inválido nunca llega al dominio.
 *
 * Errores: `IPC_INVALID_REQUEST`, con la ruta declarada del primer campo inválido si la hay; `IPC_ABORTED`; y lo que
 * devuelva `settle`. Si el handler rechaza, el rechazo sube a `safeHandler`, que responde `IPC_INTERNAL`.
 *
 * Complejidad: O(n) tiempo y memoria; n = tamaño del payload, que recorre el esquema del pedido.
 *
 * @typeParam Req - Esquema Zod del pedido.
 * @typeParam Res - Esquema Zod de la respuesta.
 * @param contract - Esquemas de pedido y de respuesta del canal.
 * @param handler - Handler de dominio del canal.
 * @param call - Payload, señal y logger de esta llamada.
 * @returns `IpcResult` ya validado.
 */
async function run<Req extends z.ZodType, Res extends z.ZodType>(
  contract: IpcContractEntry<Req, Res>,
  handler: IpcHandler<z.output<Req>, z.output<Res>>,
  call: Call,
): Promise<IpcResult<z.output<Res>>> {
  if (call.signal.aborted) return ipcFailure('IPC_ABORTED');
  const request = parse(contract.request, call.payload);
  if (!request.ok) {
    call.log.warn('ipc request rejected');
    return ipcFailure('IPC_INVALID_REQUEST', request.fieldPath);
  }
  const outcome = await raceAbort(invoke(handler, request.value, call.signal), call.signal);
  if (outcome === ABORTED) return ipcFailure('IPC_ABORTED');
  return settle(contract, outcome, call.log);
}

/**
 * Llama al handler y convierte cualquier `throw` síncrono en rechazo de la promesa.
 *
 * Porqué: un handler mal escrito puede lanzar antes de devolver una promesa, o devolver algo que no lo es. El
 * `new Promise` absorbe los dos casos, así `raceAbort` siempre recibe una promesa.
 *
 * Efectos: ejecuta el handler, que puede hacer E/S según el canal.
 *
 * @typeParam Req - Pedido ya validado.
 * @typeParam Res - Dato de éxito.
 * @param handler - Handler de dominio del canal.
 * @param request - Pedido ya validado.
 * @param signal - Señal de cancelación de la llamada.
 * @returns Promesa con el valor del handler, sin tipar: `settle` lo valida.
 */
function invoke<Req, Res>(handler: IpcHandler<Req, Res>, request: Req, signal: AbortSignal): Promise<unknown> {
  // `new Promise` vuelve rechazo un `throw` sincrónico y promesa un valor que no lo es: el handler puede eludir su tipo.
  return new Promise((resolve) => {
    resolve(handler(request, signal));
  });
}

/**
 * Valida el resultado del handler y lo traduce a `IpcResult`.
 *
 * Un resultado `ok: false` pasa por `handlerFailure`. Un resultado con forma inesperada se reporta como
 * `IPC_INTERNAL`, y una respuesta que no cumple el esquema de salida, como `IPC_INVALID_RESPONSE`. Ninguno de los dos
 * lleva ruta: son errores del código, no del usuario, y no hay campo que citar.
 *
 * Porqué: cada propiedad se lee una sola vez. Un getter no puede validar un valor y entregar otro.
 *
 * Complejidad: O(m) tiempo y memoria; m = tamaño de la respuesta.
 *
 * @typeParam Req - Esquema Zod del pedido.
 * @typeParam Res - Esquema Zod de la respuesta.
 * @param contract - Esquemas del canal: `request` filtra la ruta de un error y `response` valida el dato.
 * @param outcome - Lo que devolvió el handler, sin validar.
 * @param log - Logger aislado para los avisos.
 * @returns `IpcResult` con el dato validado o con un error de la lista cerrada.
 */
function settle<Req extends z.ZodType, Res extends z.ZodType>(
  contract: IpcContractEntry<Req, Res>,
  outcome: unknown,
  log: Logger,
): IpcResult<z.output<Res>> {
  // Cada propiedad se lee una sola vez: un getter no puede validar un valor y entregar otro.
  if (!isObject(outcome)) {
    log.error('ipc handler result malformed');
    return ipcFailure('IPC_INTERNAL');
  }
  const ok: unknown = Reflect.get(outcome, 'ok');
  if (ok === false) return handlerFailure(contract.request, Reflect.get(outcome, 'error'), log);
  if (ok !== true) {
    log.error('ipc handler result malformed');
    return ipcFailure('IPC_INTERNAL');
  }
  const response = parse(contract.response, Reflect.get(outcome, 'value'));
  if (response.ok) return { ok: true, data: response.value };
  log.error('ipc response rejected');
  return ipcFailure('IPC_INVALID_RESPONSE');
}

/**
 * Convierte el error de un handler en un fallo del borde.
 *
 * Solo toma el código, si está en la lista cerrada, y la ruta, si es texto y el esquema del pedido la declara. El resto
 * del error (mensaje, pila, datos) se descarta. Si el código no está en la lista, responde `IPC_INTERNAL`.
 *
 * Complejidad: O(l) tiempo y memoria; l = largo de la ruta que devolvió el handler.
 *
 * @param request - Esquema del pedido, contra el que se filtra la ruta.
 * @param error - Lo que el handler puso en `error`, sin validar.
 * @param log - Logger aislado para los avisos.
 * @returns El fallo con código y ruta declarada, o `IPC_INTERNAL`.
 */
function handlerFailure(request: z.ZodType, error: unknown, log: Logger): Failure {
  // Del error del handler solo se toman el código, si es de la lista, y la ruta, filtrada contra el pedido.
  const code: unknown = isObject(error) ? Reflect.get(error, 'code') : undefined;
  if (!isObject(error) || !isIpcErrorCode(code)) {
    log.error('ipc handler error rejected');
    return ipcFailure('IPC_INTERNAL');
  }
  const rawPath: unknown = Reflect.get(error, 'fieldPath');
  return ipcFailure(code, typeof rawPath === 'string' ? declaredPath(request, pathSegments(rawPath)) : undefined);
}

/**
 * Valida `value` con `schema` y devuelve el dato, o la ruta declarada del primer problema.
 *
 * Un `throw` dentro del valor (un getter, una trampa de Proxy) se trata como valor inválido, sin ruta ni mensaje: el
 * error de ese `throw` puede citar el payload, así que no sale de acá. Solo se mira el primer problema de Zod, y la ruta
 * se corta en el primer segmento que el esquema no declara (`declaredPath`).
 *
 * Complejidad: O(n) tiempo y memoria; n = tamaño del valor recorrido por el esquema.
 *
 * @typeParam S - Esquema Zod que valida el valor.
 * @param schema - Esquema de referencia.
 * @param value - Valor sin validar.
 * @returns `{ ok: true, value }` con el dato parseado, o `{ ok: false }` con `fieldPath` si la ruta está declarada.
 */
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

/**
 * Dice si `value` puede tener propiedades: un objeto no nulo o una función.
 *
 * Porqué: `Reflect.get` exige un objeto. Con un primitivo lanzaría, y el borde no debe lanzar.
 *
 * @param value - Valor sin validar.
 * @returns `true` si `value` es un objeto no nulo o una función.
 */
function isObject(value: unknown): value is object {
  return (typeof value === 'object' && value !== null) || typeof value === 'function';
}
