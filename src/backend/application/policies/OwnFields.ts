// Lectura defensiva de los valores que el autorizador no controla (001 T059, NC-001.9): el pedido, el veredicto de una
// regla y la respuesta del registro. Un *getter* que lanza, un Proxy revocado o una propiedad heredada de un
// `Object.prototype` contaminado no pueden autorizar, ni sacar de `authorize` su excepción, que puede citar un secreto.
// Todo lo que el autorizador lee de esos valores pasa por `readOwn`; lo que entrega (la copia del pedido, el permiso)
// pasa por `freezeOwn`.
import { err, ok, type Result } from '@shared/result';

/** Leer la propiedad lanzó: el valor no se puede usar. */
export type Unreadable = 'UNREADABLE';

/**
 * Lee la propiedad propia `key` de `value` sin dejar escapar una excepción. Nunca lanza.
 *
 * Por qué: un *getter* del pedido o un Proxy revocado pueden lanzar, y la excepción puede traer datos del llamador.
 * Por eso se descarta el mensaje y solo sale el marcador `UNREADABLE`.
 *
 * @param value - Objeto a leer. Si no es un objeto (o es `null`), el resultado es `ok(undefined)`.
 * @param key - Nombre de la propiedad propia. Una propiedad heredada no cuenta.
 * @returns `ok` con el valor de la propiedad, o `ok(undefined)` si no es propia; `err('UNREADABLE')` si leerla lanzó.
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
 * Arma un prototipo congelado que responde `undefined` en cada una de `keys`.
 *
 * Por qué: un campo opcional ausente tiene que leerse `undefined` aunque `Object.prototype` esté contaminado. Como
 * prototipo congelado, ni el llamador ni un objeto ajeno pueden cambiar esa respuesta.
 *
 * @param keys - Nombres de los campos que el prototipo tiene que responder `undefined`.
 * @returns Un objeto congelado sin propiedades propias, con cada una de `keys` definida en `undefined`.
 *
 * Complejidad: O(k) tiempo y memoria, k = `keys`; se llama al cargar el módulo, no por pedido.
 */
export function absentFields(...keys: readonly string[]): object {
  const descriptors: PropertyDescriptorMap = {};
  for (const key of keys) {
    descriptors[key] = { value: undefined };
  }
  return Object.freeze(Object.defineProperties({}, descriptors));
}

/**
 * Congela `value` en su lugar con `absent` como prototipo: una clave opcional que no vino se lee `undefined` aunque
 * `Object.prototype` esté contaminado, y las claves propias no cambian.
 *
 * Efectos: modifica `value` (le cambia el prototipo y lo congela); no devuelve una copia. Por eso el llamador tiene que
 * pasarle un objeto que haya armado él mismo.
 *
 * @typeParam T - Tipo del objeto congelado.
 * @param value - Objeto a congelar. Tiene que ser extensible: si ya está congelado, lanza.
 * @param absent - Prototipo armado con `absentFields`.
 * @returns El mismo `value`, congelado y de solo lectura.
 * @throws {TypeError} Si `value` no es extensible, porque `Object.setPrototypeOf` no puede cambiar su prototipo.
 *
 * Complejidad: O(c) tiempo, c = claves propias de `value`; O(1) memoria adicional.
 */
export function freezeOwn<T extends object>(value: T, absent: object): Readonly<T> {
  Object.setPrototypeOf(value, absent);
  return Object.freeze(value);
}
