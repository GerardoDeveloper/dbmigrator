// Serialización de los valores JSON que guardan los Repository de la App DB (001 T042, §14, FR-017). Invariante: lo
// que se acepta al escribir se lee igual. Como un esquema Zod puede transformar (`.transform`, `z.date()`, valores por
// defecto) y JSON pierde cosas (`-0`, `undefined`, prototipos, huecos de un arreglo), el valor se guarda solo si la
// ida y vuelta completa (esquema → JSON → esquema) devuelve exactamente lo recibido.
import type { z } from 'zod';

type Pair = readonly [unknown, unknown];

/**
 * Serializa `value` para guardarlo, solo si se va a leer igual.
 *
 * Complejidad: O(b) en tiempo y memoria; b = tamaño del valor (dos pasadas del esquema, un stringify, un parse y una
 * comparación).
 *
 * @param schema - Esquema con el que se valida al escribir y al leer.
 * @param value - Valor recibido.
 * @returns El texto JSON, o `undefined` si no cumple el esquema, no es JSON (bigint, ciclo, función) o la ida y
 * vuelta no lo devuelve igual. No lanza: un valor o un esquema que lanza cuenta como no serializable.
 */
export function encodeStoredJson<T>(schema: z.ZodType<T>, value: unknown): string | undefined {
  try {
    const parsed = schema.safeParse(value);
    if (!parsed.success) return undefined;
    const text: unknown = JSON.stringify(parsed.data);
    if (typeof text !== 'string') return undefined;
    const reread = schema.safeParse(JSON.parse(text));
    return reread.success && sameJson(value, reread.data) ? text : undefined;
  } catch {
    // JSON.stringify lanza con un bigint o un ciclo; un Proxy o un `refine` pueden lanzar cualquier cosa.
    return undefined;
  }
}

/**
 * Igualdad estricta entre valores JSON: `null`, booleanos, textos, números finitos (distingue `-0` de `0`), arreglos
 * densos y objetos planos con las mismas claves propias. Cualquier otra cosa (`Date`, `undefined`, símbolos, claves
 * no enumerables, prototipos ajenos) hace que dé `false`. Iterativa, para no agotar la pila con datos profundos.
 *
 * Complejidad: O(b) en tiempo y memoria; b = cantidad de nodos de los dos valores.
 *
 * @param left - Un valor.
 * @param right - El otro.
 * @returns `true` si son el mismo valor JSON.
 */
export function sameJson(left: unknown, right: unknown): boolean {
  const pending: Pair[] = [[left, right]];
  for (let pair = pending.pop(); pair !== undefined; pair = pending.pop()) {
    if (!sameNode(pair[0], pair[1], pending)) return false;
  }
  return true;
}

/**
 * Compara un nodo y encola sus hijos.
 *
 * @param left - Nodo de un lado.
 * @param right - Nodo del otro.
 * @param pending - Pila de pares por comparar.
 * @returns `false` si el nodo ya difiere.
 */
function sameNode(left: unknown, right: unknown, pending: Pair[]): boolean {
  if (typeof left !== 'object' || left === null || typeof right !== 'object' || right === null) {
    return sameScalar(left, right);
  }
  if (Array.isArray(left)) return Array.isArray(right) && pushItems(left, right, pending);
  return !Array.isArray(right) && isPlainObject(left) && isPlainObject(right) && pushFields(left, right, pending);
}

/**
 * Igualdad de dos valores que no son ambos objetos.
 *
 * @param left - Un valor.
 * @param right - El otro.
 * @returns `true` si son el mismo `null`, booleano, texto o número finito (`Object.is`, así `-0` no iguala a `0`).
 */
function sameScalar(left: unknown, right: unknown): boolean {
  if (left === null || typeof left === 'string' || typeof left === 'boolean') return left === right;
  return typeof left === 'number' && Number.isFinite(left) && Object.is(left, right);
}

/**
 * Encola los elementos de dos arreglos densos del mismo largo.
 *
 * @param left - Arreglo de un lado.
 * @param right - Arreglo del otro.
 * @param pending - Pila de pares.
 * @returns `false` si el largo difiere o alguno tiene huecos o propiedades extra.
 */
function pushItems(left: readonly unknown[], right: readonly unknown[], pending: Pair[]): boolean {
  // Un arreglo denso y sin extras tiene como claves propias sus índices y `length`.
  /**
   * Indica si un arreglo es denso y no tiene propiedades extra.
   *
   * @param items - Arreglo a revisar.
   * @returns `true` si sus claves propias son solo sus índices y `length`.
   */
  const dense = (items: readonly unknown[]): boolean => Reflect.ownKeys(items).length === items.length + 1;
  if (left.length !== right.length || !dense(left) || !dense(right)) return false;
  for (const [index, item] of left.entries()) pending.push([item, right[index]]);
  return true;
}

/**
 * Encola los campos de dos objetos planos con las mismas claves.
 *
 * @param left - Objeto de un lado.
 * @param right - Objeto del otro.
 * @param pending - Pila de pares.
 * @returns `false` si las claves difieren o alguno tiene símbolos o claves no enumerables.
 */
function pushFields(left: object, right: object, pending: Pair[]): boolean {
  const keys = Object.keys(left);
  /**
   * Indica si un objeto no tiene más claves propias que las `count` enumerables (ni símbolos ni no enumerables).
   *
   * @param value - Objeto a revisar.
   * @param count - Cantidad de claves enumerables que tiene que tener.
   * @returns `true` si la cantidad de claves propias coincide.
   */
  const plain = (value: object, count: number): boolean => Reflect.ownKeys(value).length === count;
  if (!plain(left, keys.length) || !plain(right, keys.length)) return false;
  for (const key of keys) {
    if (!Object.hasOwn(right, key)) return false;
    pending.push([Reflect.get(left, key), Reflect.get(right, key)]);
  }
  return true;
}

/**
 * Si el objeto es un objeto literal (prototipo `Object.prototype` o `null`).
 *
 * @param value - Objeto a mirar.
 * @returns `true` si es plano.
 */
function isPlainObject(value: object): boolean {
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}
