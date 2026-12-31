// Lectura defensiva de los valores que el autorizador no controla (001 T059, NC-001.9): el pedido, el veredicto de una
// regla y la respuesta del registro. Un *getter* que lanza, un Proxy revocado o una propiedad heredada de un
// `Object.prototype` contaminado no pueden autorizar, ni sacar de `authorize` su excepción, que puede citar un secreto.
// Todo lo que el autorizador lee de esos valores pasa por `readOwn`; lo que entrega (la copia del pedido, el permiso)
// pasa por `freezeOwn`.
import { err, ok, type Result } from '@shared/result';

/** Leer la propiedad lanzó: el valor no se puede usar. */
export type Unreadable = 'UNREADABLE';

/**
 * Lee la propiedad propia `key` de `value` sin dejar escapar una excepción.
 *
 * Complejidad: O(1).
 */
export function readOwn(value: unknown, key: string): Result<unknown, Unreadable> {
  if (typeof value !== 'object' || value === null) {
    return ok(undefined);
  }
  try {
    if (!Object.hasOwn(value, key)) {
      return ok(undefined);
    }
    const field: unknown = (value as Readonly<Record<string, unknown>>)[key];
    return ok(field);
  } catch {
    // La excepción no se propaga ni se guarda: su mensaje puede traer datos del llamador.
    return err('UNREADABLE');
  }
}

/**
 * Prototipo congelado que responde `undefined` en cada una de `keys`.
 *
 * Complejidad: O(k), k = claves; se llama al cargar el módulo, no por pedido.
 */
export function absentFields(...keys: readonly string[]): object {
  const descriptors: PropertyDescriptorMap = {};
  for (const key of keys) {
    descriptors[key] = { value: undefined };
  }
  return Object.freeze(Object.defineProperties({}, descriptors));
}

/**
 * Congela `value` con `absent` (de `absentFields`) como prototipo: una clave opcional que no vino se lee `undefined`
 * aunque `Object.prototype` esté contaminado, y las claves propias siguen siendo las mismas.
 *
 * Complejidad: O(c), c = claves propias de `value`.
 */
export function freezeOwn<T extends object>(value: T, absent: object): Readonly<T> {
  Object.setPrototypeOf(value, absent);
  return Object.freeze(value);
}
