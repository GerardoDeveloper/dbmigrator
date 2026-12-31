// Ruta de campo que puede cruzar el IPC (001 T031): solo claves que declara el esquema del pedido e índices de
// arreglos. La clave de un registro o una clave desconocida son datos del usuario (pueden ser el secreto mismo), así
// que la ruta se corta ahí. Vale igual para la ruta de un error de Zod y para la que devuelve un handler.
import { z } from 'zod';

// Un índice de arreglo en forma canónica: sin ceros a la izquierda ni signo.
const INDEX = /^(?:0|[1-9][0-9]*)$/u;

/**
 * Devuelve la parte de `path` que el esquema declara, como ruta con puntos (`items.0.name`).
 *
 * Recorre el esquema segmento a segmento y corta en el primero que no declara. Solo atraviesa claves propias de un
 * objeto (como texto o como número, así una clave numérica declarada se alcanza también desde un `fieldPath` de
 * handler) e índices numéricos de un arreglo; un registro, una unión o una tupla cortan la ruta.
 *
 * Porqué: en un registro la clave es un dato del usuario, y puede ser el secreto mismo. No debe cruzar el IPC.
 * Límite: una clave que contiene `.` no se puede representar, porque la ruta se separa por puntos.
 *
 * Complejidad: O(d) tiempo y memoria; d = segmentos de la ruta.
 *
 * @param schema - Esquema raíz contra el que se mira la ruta.
 * @param path - Segmentos de la ruta: claves o índices numéricos, en el orden del esquema.
 * @returns La ruta declarada, o `undefined` si ni el primer segmento está declarado.
 */
export function declaredPath(schema: z.ZodType, path: readonly PropertyKey[]): string | undefined {
  const kept: string[] = [];
  let current: unknown = schema;
  for (const segment of path) {
    const child = childOf(current, segment);
    if (child === undefined) break;
    kept.push(String(segment));
    current = child;
  }
  return kept.length === 0 ? undefined : kept.join('.');
}

/**
 * Separa una ruta con puntos en segmentos. Los que tienen forma de índice quedan como número.
 *
 * Porqué: así `declaredPath` busca un índice en un arreglo; contra un objeto, el número vale solo si la clave
 * numérica está declarada.
 *
 * Complejidad: O(n) tiempo y memoria; n = largo de `fieldPath`.
 *
 * @param fieldPath - Ruta con puntos, como la devuelve un handler.
 * @returns Segmentos en orden. Un segmento vacío queda como cadena vacía.
 */
export function pathSegments(fieldPath: string): PropertyKey[] {
  // Un segmento con forma de índice se lee como número: vale contra un arreglo y contra una clave numérica declarada.
  return fieldPath.split('.').map((segment) => (INDEX.test(segment) ? Number(segment) : segment));
}

/**
 * Devuelve el esquema hijo que declara `segment`, o `undefined` si el padre no lo declara.
 *
 * Solo mira objetos (`z.ZodObject`, por su `shape`) con la clave propia (`Object.hasOwn`, para que `constructor` no
 * cuente) y arreglos (`z.ZodArray`, por su `element`) con índice numérico. Usa solo la API pública de Zod 4.
 * Porqué: sin esa guarda, una clave heredada del prototipo pasaría como declarada.
 *
 * @param schema - Esquema padre. Puede venir envuelto en `optional`, `nullable` o `default`.
 * @param segment - Clave o índice del segmento.
 * @returns El esquema del hijo, o `undefined` si el padre no lo declara.
 */
function childOf(schema: unknown, segment: PropertyKey): unknown {
  const inner = unwrap(schema);
  if (inner instanceof z.ZodObject && typeof segment !== 'symbol') {
    const key = String(segment);
    return Object.hasOwn(inner.shape, key) ? inner.shape[key] : undefined;
  }
  if (inner instanceof z.ZodArray && typeof segment === 'number') return inner.element;
  return undefined;
}

/**
 * Quita los envoltorios `optional`, `nullable` y `default`, que no cambian la forma del valor.
 *
 * Porqué: en `name?: string` hay que dejar atravesar `name`. Sin esto, la ruta se cortaría en cada campo opcional.
 * Los demás envoltorios no se desenvuelven: el contrato no los usa (NC-012.5).
 *
 * @param schema - Esquema que puede venir envuelto.
 * @returns El esquema interior, sin los tres envoltorios.
 */
function unwrap(schema: unknown): unknown {
  let current = schema;
  while (current instanceof z.ZodOptional || current instanceof z.ZodNullable || current instanceof z.ZodDefault) {
    current = current.unwrap();
  }
  return current;
}
