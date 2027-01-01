// Router IPC de `core` (001 T031, §12.1 ajustado por NC-012.5): una tabla `canal → handler envuelto en safeHandler`,
// armada una vez desde el mapa único del contrato. Exige un handler por canal (lo comprueba el compilador), rechaza
// cualquier otro nombre sin citarlo, incluidos los de la cadena de prototipos (`__proto__`, `constructor`), y nunca
// lanza ni rechaza: `guardHandler` no rechaza y el único aviso propio va por el logger, aislado una sola vez.
import type { Logger } from '@application/ports/Logger';
import {
  IPC_CONTRACT,
  isIpcChannel,
  type IpcChannel,
  type IpcRequest,
  type IpcResponse,
  type IpcResult,
} from '@shared/contracts/ipc';

import { isolateLogger } from './isolatedLogger';
import { guardHandler, ipcFailure, type IpcHandler, type SafeIpcHandler } from './safeHandler';

/**
 * Un handler de dominio por canal del contrato.
 *
 * Porqué: el tipo mapeado hace que el compilador exija el handler de cada canal. Un canal sin handler no compila, así
 * no hay un canal que responda sin lógica en ejecución.
 */
export type IpcHandlers = { readonly [C in IpcChannel]: IpcHandler<IpcRequest<C>, IpcResponse<C>> };

/**
 * Despachador de canales del IPC: la única puerta de entrada de `core` para los pedidos del renderer.
 */
export interface IpcRouter {
  /**
   * Despacha un pedido al handler de su canal.
   *
   * Nunca lanza ni rechaza. Un canal que no está en el contrato (incluidos `__proto__` o `constructor`) responde
   * `IPC_UNKNOWN_CHANNEL` sin citar el nombre recibido, porque ese nombre viene del renderer.
   *
   * Complejidad: O(1) más la validación del handler, que sigue lo que dice `safeHandler`.
   *
   * @param channel - Nombre del canal, sin validar.
   * @param payload - Pedido sin validar.
   * @param signal - Señal de cancelación de la llamada.
   * @returns `IpcResult` del canal; siempre resuelve.
   */
  dispatch(channel: unknown, payload: unknown, signal: AbortSignal): Promise<IpcResult<unknown>>;
}

/**
 * Arma el router: una tabla `canal → handler envuelto en safeHandler`, construida una sola vez.
 *
 * Porqué: un `Map` y no un objeto, porque `get('__proto__')` en un objeto mira la cadena de prototipos. Los canales se
 * toman del contrato, así el router no tiene una lista propia que pueda desfasarse.
 *
 * Efectos: ninguno fuera del logger aislado. La tabla queda en memoria mientras viva el router.
 *
 * Complejidad: O(c) tiempo y memoria; c = canales del contrato.
 *
 * @param handlers - Un handler por canal del contrato.
 * @param logger - Logger del borde; se aísla una sola vez acá y lo comparten todos los canales.
 * @returns El router listo para despachar.
 */
export function createIpcRouter(handlers: IpcHandlers, logger: Logger): IpcRouter {
  const log = isolateLogger(logger);
  // Un `Map` y no un objeto: `get('__proto__')` no ve la cadena de prototipos.
  const table = new Map<IpcChannel, SafeIpcHandler<unknown>>();
  const bound = bindAll(handlers, log);
  for (const channel of Object.keys(IPC_CONTRACT)) {
    if (isIpcChannel(channel)) table.set(channel, bound[channel]);
  }
  return {
    /**
     * Despacha un pedido al handler de su canal. Implementa `IpcRouter.dispatch`.
     *
     * Nunca lanza ni rechaza. Un canal fuera del contrato responde `IPC_UNKNOWN_CHANNEL` sin citar su nombre.
     *
     * Efectos: si el canal no existe, escribe un aviso `warn` en el logger aislado. No hace otra E/S.
     *
     * @param channel - Nombre del canal, sin validar; `isIpcChannel` mira su tipo antes de usarlo como clave.
     * @param payload - Pedido sin validar; lo valida el handler del canal.
     * @param signal - Señal de cancelación de la llamada.
     * @returns `IpcResult` del canal; siempre resuelve.
     */
    dispatch: (channel, payload, signal) => {
      // `isIpcChannel` mira el tipo antes que nada: un objeto, un Proxy o un símbolo no llegan a convertirse en texto.
      const handler = isIpcChannel(channel) ? table.get(channel) : undefined;
      if (handler !== undefined) return handler(payload, signal);
      // Sin citar el nombre recibido: viene del renderer.
      log.warn('ipc channel rejected');
      return Promise.resolve(ipcFailure('IPC_UNKNOWN_CHANNEL'));
    },
  };
}

/**
 * Envuelve el handler de cada canal con `guardHandler`, atado al esquema de ese mismo canal.
 *
 * Porqué: un renglón por canal, con el nombre escrito en el contrato, el esquema y el handler. El tipo mapeado del
 * retorno hace que un canal sin renglón no compile; un recorrido genérico sobre el mapa no compila con más de un canal,
 * porque TypeScript resuelve el esquema y el handler como uniones separadas y no puede comprobar que se correspondan.
 *
 * @param handlers - Un handler por canal del contrato.
 * @param log - Logger del borde, ya aislado.
 * @returns Un handler de borde por canal, que nunca rechaza.
 */
function bindAll(handlers: IpcHandlers, log: Logger): { readonly [C in IpcChannel]: SafeIpcHandler<IpcResponse<C>> } {
  return {
    'app:getInfo': guardHandler(IPC_CONTRACT['app:getInfo'], handlers['app:getInfo'], log),
    'log:write': guardHandler(IPC_CONTRACT['log:write'], handlers['log:write'], log),
  };
}
