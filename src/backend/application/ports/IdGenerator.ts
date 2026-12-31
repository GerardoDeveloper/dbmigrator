// Puerto de generación de identificadores (001 T011, data-model.md §6.1): todo identificador nace acá, como UUID v7
// ya marcado con su tipo. Lo implementan UuidV7IdGenerator en infrastructure/system y SequentialIdGenerator en las
// pruebas; el dominio solo valida el formato (T012).
import type { IdentifierType, Identifiers } from '@domain/value-objects/Identifier';

/**
 * Generador de identificadores tipados. Patrón: puerto de un Adapter (Art. XVIII), porque la generación depende del
 * reloj y de la aleatoriedad del SO.
 */
export interface IdGenerator {
  /** Un UUID v7 nuevo marcado como `type`; los de un mismo generador quedan en orden estricto. */
  next<K extends IdentifierType>(type: K): Identifiers[K];
}
