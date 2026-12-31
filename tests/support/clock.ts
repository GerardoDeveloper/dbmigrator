// Reloj de prueba (001 T011, arquitectura-y-procesos.md §4.4): implementa el puerto Clock con un tiempo que solo
// cambia cuando la prueba lo pide. No entra en el producto.
import type { Clock } from '@application/ports/Clock';

/**
 * Reloj manual. Permite retroceder (`set`) para probar un reloj del SO que se ajusta hacia atrás.
 */
export class FakeClock implements Clock {
  #now: number;

  constructor(startMs = 0) {
    this.#now = checkedMs(startMs);
  }

  now(): number {
    return this.#now;
  }

  /** Avanza el reloj `ms` milisegundos (entero no negativo). */
  advance(ms: number): void {
    this.#now = checkedMs(this.#now + checkedMs(ms));
  }

  /** Pone el reloj en `ms`, también hacia atrás. */
  set(ms: number): void {
    this.#now = checkedMs(ms);
  }
}

/** Devuelve `ms` si es un entero seguro no negativo; si no, lanza `RangeError`. */
function checkedMs(ms: number): number {
  if (!Number.isSafeInteger(ms) || ms < 0) {
    throw new RangeError(`FakeClock: ${String(ms)} no es un entero de milisegundos no negativo`);
  }
  return ms;
}
