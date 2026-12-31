// Adaptador del puerto Clock sobre el reloj del SO (001 T011). Vive en infrastructure/system porque engine-host solo
// puede importar esa infraestructura y otras de NC-001.8, y también necesita el reloj.
import type { Clock } from '@application/ports/Clock';

/**
 * Reloj de pared del SO. Patrón: Adapter, porque `Date.now()` es tecnología externa y las pruebas lo reemplazan por
 * FakeClock.
 */
export class SystemClock implements Clock {
  /** Milisegundos enteros desde la época Unix, en UTC. */
  now(): number {
    return Date.now();
  }
}
