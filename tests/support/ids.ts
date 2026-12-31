// Generador de identificadores de prueba (001 T011, data-model.md §6.1: «En tests se usa SequentialIdGenerator»):
// UUID v7 válidos y previsibles, el n-ésimo con n en los últimos 12 dígitos. No entra en el producto.
import type { IdGenerator } from '@application/ports/IdGenerator';
import { parseIdentifier, type IdentifierType, type Identifiers } from '@domain/value-objects/Identifier';

const PREFIX = '00000000-0000-7000-8000-';
const SEQUENCE_DIGITS = 12;

/**
 * Identificadores `00000000-0000-7000-8000-000000000001`, `…002`, … en orden estricto, compartido por todos los tipos.
 */
export class SequentialIdGenerator implements IdGenerator {
  #last = 0;

  /**
   * Devuelve el siguiente identificador de la secuencia, marcado como `type`.
   *
   * @typeParam K - Identificador del catálogo que se pide. La marca no cambia el valor.
   * @param type - Identificador a marcar.
   * @returns El UUID v7 con el número siguiente en sus últimos 12 dígitos hexadecimales.
   * @throws {RangeError} Si la secuencia pasa de 2^48 − 1, el máximo de 12 dígitos.
   *
   * @remarks
   * Efectos: avanza el contador del generador; no es idempotente. Por qué: con números previsibles, un fallo de prueba
   * se reproduce igual en cada corrida.
   */
  next<K extends IdentifierType>(type: K): Identifiers[K] {
    this.#last += 1;
    const parsed = parseIdentifier(type, `${PREFIX}${this.#last.toString(16).padStart(SEQUENCE_DIGITS, '0')}`);
    // Solo falla si la secuencia pasa de 12 dígitos, a los 2^48 identificadores.
    if (!parsed.ok) {
      throw new RangeError('SequentialIdGenerator: se agotó la secuencia de 48 bits');
    }
    return parsed.value;
  }
}
