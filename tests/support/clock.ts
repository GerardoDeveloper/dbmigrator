// Reloj de prueba (001 T011, arquitectura-y-procesos.md §4.4): implementa el puerto Clock con un tiempo que solo
// cambia cuando la prueba lo pide. No entra en el producto.
import type { Clock } from '@application/ports/Clock';

/**
 * Reloj manual. Permite retroceder (`set`) para probar un reloj del SO que se ajusta hacia atrás.
 */
export class FakeClock implements Clock {
  #now: number;

  /**
   * Crea el reloj en `startMs`.
   *
   * @param startMs - Milisegundos iniciales; entero seguro no negativo. Por defecto `0`, la época Unix.
   * @throws {RangeError} Si `startMs` no es un entero seguro no negativo.
   */
  constructor(startMs = 0) {
    this.#now = checkedMs(startMs);
  }

  /**
   * Devuelve el tiempo fijado por la prueba, sin avanzarlo.
   *
   * @returns Milisegundos desde la época Unix. Es el mismo en cada llamada hasta que la prueba usa `advance` o `set`.
   */
  now(): number {
    return this.#now;
  }

  /**
   * Avanza el reloj `ms` milisegundos.
   *
   * @param ms - Milisegundos a sumar; entero seguro no negativo.
   * @throws {RangeError} Si `ms` no es un entero seguro no negativo, o si la suma sale del rango de enteros seguros.
   */
  advance(ms: number): void {
    this.#now = checkedMs(this.#now + checkedMs(ms));
  }

  /**
   * Pone el reloj en `ms`, también hacia atrás.
   *
   * @param ms - Nuevo tiempo en milisegundos; entero seguro no negativo.
   * @throws {RangeError} Si `ms` no es un entero seguro no negativo.
   */
  set(ms: number): void {
    this.#now = checkedMs(ms);
  }
}

/**
 * Devuelve `ms` si es un entero seguro no negativo; si no, lanza `RangeError`.
 *
 * @param ms - Valor a validar.
 * @returns El mismo valor, sin cambios.
 * @throws {RangeError} Si `ms` es negativo, fraccionario, NaN, infinito o fuera del rango de enteros seguros.
 */
function checkedMs(ms: number): number {
  if (!Number.isSafeInteger(ms) || ms < 0) {
    throw new RangeError(`FakeClock: ${String(ms)} no es un entero de milisegundos no negativo`);
  }
  return ms;
}
