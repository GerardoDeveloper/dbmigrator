// Adaptador del puerto Clock sobre el reloj del SO (001 T011). Vive en infrastructure/system porque engine-host solo
// puede importar esa infraestructura y otras de NC-001.8, y también necesita el reloj.
import type { Clock } from '@application/ports/Clock';

/**
 * Reloj de pared del SO. Patrón: Adapter, porque `Date.now()` es tecnología externa y las pruebas lo reemplazan por
 * FakeClock.
 */
export class SystemClock implements Clock {
  /**
   * Devuelve la hora de pared del SO como milisegundos enteros desde la época Unix, en UTC.
   *
   * @returns Milisegundos desde 1970-01-01T00:00:00Z.
   *
   * @remarks
   * Efectos: lee el reloj del SO; no hace E/S. No es monótono: si el SO ajusta la hora hacia atrás (por ejemplo, con
   * NTP), el valor también retrocede. Por eso `lib/uuid` no asume que el reloj suba.
   */
  now(): number {
    return Date.now();
  }
}
