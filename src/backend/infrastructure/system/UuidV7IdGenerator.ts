// Adaptador del puerto IdGenerator con lib/uuid (001 T011, Art. II 1.10.1): lib genera el UUID v7 y el dominio valida
// el formato y le pone la marca. Vive en infrastructure/system por la misma razón que SystemClock (NC-001.8).
import { randomFillSync } from 'node:crypto';

import type { Clock } from '@application/ports/Clock';
import type { IdGenerator } from '@application/ports/IdGenerator';
import { parseIdentifier, type IdentifierType, type Identifiers } from '@domain/value-objects/Identifier';
import { createUuidV7Generator, type UuidV7Generator } from '@lib/uuid';

/**
 * Identificadores tipados sobre un generador de UUID v7. Patrón: Adapter, porque traduce la función genérica de
 * `lib/uuid` al puerto de la aplicación.
 */
export class UuidV7IdGenerator implements IdGenerator {
  readonly #generate: UuidV7Generator;

  /**
   * Guarda el generador de UUID v7 que usa este adaptador.
   *
   * @param generate - Generador de `lib/uuid` ya creado. Se inyecta para que las pruebas le pasen un reloj y bytes fijos.
   *
   * @remarks
   * Efectos: ninguno; no genera nada hasta que se llama `next`. El orden de los UUID vive dentro de `generate`: dos
   * adaptadores que compartan un mismo generador comparten ese orden.
   */
  constructor(generate: UuidV7Generator) {
    this.#generate = generate;
  }

  /**
   * Devuelve un UUID v7 nuevo marcado como `type`.
   *
   * @typeParam K - Identificador del catálogo que se quiere generar.
   * @param type - Identificador a marcar.
   * @returns El UUID con la marca `Identifiers[K]`.
   * @throws {Error} Si el generador devuelve algo que no es un UUID v7 canónico. Es un defecto del generador, no un caso
   * esperado, por eso se lanza y no se devuelve como `Result`.
   * @throws {RangeError} Si el reloj está fuera de rango o se agota el contador en el último milisegundo; lo lanza
   * `lib/uuid` y este método lo propaga.
   *
   * @remarks
   * Efectos: consume bytes aleatorios y avanza el estado del generador. No es idempotente: dos llamadas dan dos
   * identificadores distintos.
   */
  next<K extends IdentifierType>(type: K): Identifiers[K] {
    const parsed = parseIdentifier(type, this.#generate());
    if (!parsed.ok) {
      throw new Error(`el generador de UUID v7 devolvió un ${type} que no es un UUID v7 canónico`);
    }
    return parsed.value;
  }
}

/**
 * Crea el IdGenerator de producción: el reloj inyectado y los bytes aleatorios de `node:crypto`.
 *
 * @param clock - Reloj del puerto `Clock`. Se consulta en cada UUID, no al crear el generador, así que un reloj que
 * cambia se ve en el siguiente identificador.
 * @returns Un `IdGenerator` con su propio estado de orden. Cada llamada devuelve un generador nuevo.
 *
 * @remarks
 * Efectos: lee el reloj y la entropía del SO (`randomFillSync` es síncrono). No hace E/S de disco ni de red.
 * Por qué: el reloj entra por parámetro para que las pruebas usen `FakeClock` y ninguna dependa de la hora real.
 */
export function createSystemIdGenerator(clock: Clock): IdGenerator {
  return new UuidV7IdGenerator(
    createUuidV7Generator({
      /**
       * Lee el reloj inyectado en cada UUID; así `lib/uuid` no conoce el puerto `Clock`.
       *
       * @returns Milisegundos desde la época Unix, en UTC, tal como los devuelve `Clock.now()`.
       */
      now: () => clock.now(),
      /**
       * Llena `target` con bytes de `node:crypto`; no devuelve nada.
       *
       * @param target - Búfer de 10 bytes que `lib/uuid` reusa entre UUID. Se sobrescribe por completo.
       * @returns Nada (`void`); el resultado queda escrito en `target`.
       *
       * @remarks
       * Efectos: lee entropía del SO. Si `randomFillSync` lanza, el error sube y el generador no cambia su estado,
       * porque `lib/uuid` llama a esta función antes de actualizar el contador.
       */
      fillRandom: (target) => {
        randomFillSync(target);
      },
    }),
  );
}
