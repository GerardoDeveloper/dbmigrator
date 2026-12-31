// Router IPC de `core` (001 T031, §12.1 ajustado por NC-012.5): una tabla `canal → handler envuelto en safeHandler`,
// armada una vez desde el mapa único del contrato. Exige un handler por canal (lo comprueba el compilador), rechaza
// cualquier otro nombre sin citarlo, incluidos los de la cadena de prototipos (`__proto__`, `constructor`), y nunca
// lanza ni rechaza: `safeHandler` no rechaza y el único aviso propio va por el logger aislado.
import type { Logger } from '@application/ports/Logger';
import {
  IPC_CONTRACT,
  IPC_ERROR_CODES,
  isIpcChannel,
  type IpcChannel,
  type IpcRequest,
  type IpcResponse,
  type IpcResult,
} from '@shared/contracts/ipc';

import { isolateLogger } from './isolatedLogger';
import { ipcFailure, safeHandler, type IpcHandler, type SafeIpcHandler } from './safeHandler';

export type IpcHandlers = { readonly [C in IpcChannel]: IpcHandler<IpcRequest<C>, IpcResponse<C>> };

export interface IpcRouter {
  dispatch(channel: unknown, payload: unknown, signal: AbortSignal): Promise<IpcResult<unknown>>;
}

/** Complejidad: armado O(c), despacho O(1) más el handler; c = canales del contrato. */
export function createIpcRouter(handlers: IpcHandlers, logger: Logger): IpcRouter {
  const log = isolateLogger(logger);
  // Un `Map` y no un objeto: `get('__proto__')` no ve la cadena de prototipos.
  const table = new Map<IpcChannel, SafeIpcHandler<unknown>>();
  for (const channel of Object.keys(IPC_CONTRACT)) {
    if (isIpcChannel(channel)) table.set(channel, bind(channel, handlers[channel], log));
  }
  return {
    dispatch: (channel, payload, signal) => {
      // `isIpcChannel` mira el tipo antes que nada: un objeto, un Proxy o un símbolo no llegan a convertirse en texto.
      const handler = isIpcChannel(channel) ? table.get(channel) : undefined;
      if (handler !== undefined) return handler(payload, signal);
      // Sin citar el nombre recibido: viene del renderer.
      log.warn('ipc channel rejected');
      return Promise.resolve(ipcFailure(IPC_ERROR_CODES.unknownChannel));
    },
  };
}

function bind<C extends IpcChannel>(channel: C, handler: IpcHandlers[C], logger: Logger): SafeIpcHandler<unknown> {
  // Genérico en `C` para que el contrato y el handler queden atados al mismo canal cuando el mapa tenga varios.
  return safeHandler(IPC_CONTRACT[channel], handler, logger);
}
