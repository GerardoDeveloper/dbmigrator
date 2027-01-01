// Handler de `log:write` (001 T046, §13): el renderer manda sus avisos al log de `core`, con límite de tasa. El pedido
// ya llega validado por `safeHandler` con el contrato; acá solo se cuenta y se pasa al log del renderer.
import type { Clock } from '@application/ports/Clock';
import type { Logger } from '@application/ports/Logger';
import type { IpcRequest, IpcResponse } from '@shared/contracts/ipc';

import type { IpcHandler } from '../safeHandler';

/** Destino de los avisos del renderer. `write` no debe lanzar. */
export interface RendererLogSink {
  write(entry: IpcRequest<'log:write'>): void;
}

/** Límite de tasa: hasta `maxEntries` avisos por ventana fija de `windowMs`. */
export interface RendererLogRate {
  readonly maxEntries: number;
  readonly windowMs: number;
}

/**
 * Límite por defecto: 20 avisos cada 10 s. El manejador global de errores ya espacia los repetidos (1, 2, 4, 8…), así
 * que solo un renderer roto o comprometido llega al tope.
 */
export const RENDERER_LOG_RATE: RendererLogRate = { maxEntries: 20, windowMs: 10_000 };

/** Partes del handler. */
export interface LogWriteParts {
  readonly sink: RendererLogSink;
  readonly clock: Clock;
  /** Logger de `core`: recibe un solo aviso por ventana cuando se empieza a descartar. */
  readonly logger: Logger;
  readonly rate: RendererLogRate;
}

/**
 * Arma el handler de `log:write`.
 *
 * Contrato: responde siempre `{}`, también cuando descarta; el renderer no reintenta. La ventana se reinicia cuando el
 * reloj se alejó `windowMs` de su comienzo, hacia adelante o hacia atrás (un ajuste del reloj); un reloj que oscila
 * menos que eso no la reinicia. Con un reloj inválido no se reinicia nunca: se descarta, que es lo seguro.
 *
 * Complejidad: O(1) tiempo y memoria por pedido.
 *
 * @param parts - Destino, reloj, logger de `core` y límite.
 * @returns El handler.
 */
export function createLogWriteHandler(
  parts: LogWriteParts,
): IpcHandler<IpcRequest<'log:write'>, IpcResponse<'log:write'>> {
  const window = { start: Number.NEGATIVE_INFINITY, count: 0, warned: false };
  return (entry) => {
    const now = parts.clock.now();
    if (Math.abs(now - window.start) >= parts.rate.windowMs) {
      window.start = now;
      window.count = 0;
      window.warned = false;
    }
    if (window.count < parts.rate.maxEntries) {
      window.count += 1;
      parts.sink.write(entry);
    } else if (!window.warned) {
      window.warned = true;
      parts.logger.warn('renderer log rate limited');
    }
    return Promise.resolve({ ok: true, value: {} });
  };
}
