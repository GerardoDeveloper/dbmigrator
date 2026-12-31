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

  constructor(generate: UuidV7Generator) {
    this.#generate = generate;
  }

  /**
   * Un UUID v7 nuevo marcado como `type`.
   *
   * Errores: lanza `Error` si el generador devuelve algo que no es un UUID v7 canónico (un defecto, no un caso
   * esperado), y propaga el `RangeError` de `lib/uuid` si el reloj está fuera de rango.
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
 */
export function createSystemIdGenerator(clock: Clock): IdGenerator {
  return new UuidV7IdGenerator(
    createUuidV7Generator({
      now: () => clock.now(),
      fillRandom: (target) => {
        randomFillSync(target);
      },
    }),
  );
}
