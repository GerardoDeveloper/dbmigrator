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
 * objeto y de un arreglo, con índice numérico; un registro, una unión o una tupla cortan la ruta.
 *
 * Porqué: en un registro la clave es un dato del usuario, y puede ser el secreto mismo. No debe cruzar el IPC.
 * Límites: una clave que contiene `.` no se puede representar, porque la ruta se separa por puntos. Y desde un
 * `fieldPath` de handler, `pathSegments` lee `'0'` como índice, así que una clave de objeto numérica no se alcanza.
 *
 * Complejidad: O(d) tiempo y memoria; d = segmentos de la ruta.
 *
 * @param schema - Esquema raíz contra el que se mira la ruta.
 * @param path - Segmentos de la ruta: claves o índices numéricos, en el orden del esquema.
 * @returns La ruta declarada, o `undefined` si ni el primer segmento está declarado.
 */
export function declaredPath(schema: z.core.$ZodType, path: readonly PropertyKey[]): string | undefined {
  const kept: string[] = [];
  let current = schema;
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
 * Porqué: así `declaredPath` busca un índice en un arreglo, y nunca lo busca como clave de un objeto.
 *
 * Complejidad: O(n) tiempo y memoria; n = largo de `fieldPath`.
 *
 * @param fieldPath - Ruta con puntos, como la devuelve un handler.
 * @returns Segmentos en orden. Un segmento vacío queda como cadena vacía.
 */
export function pathSegments(fieldPath: string): PropertyKey[] {
  // Un segmento con forma de índice se lee como número para que solo valga contra un arreglo.
  return fieldPath.split('.').map((segment) => (INDEX.test(segment) ? Number(segment) : segment));
}

/**
 * Devuelve el esquema hijo que declara `segment`, o `undefined` si el padre no lo declara.
 *
 * Solo mira objetos con la clave propia (`Object.hasOwn`, para que `constructor` no cuente) y arreglos con índice
 * numérico. Porqué: sin esa guarda, una clave heredada del prototipo pasaría como declarada.
 *
 * @param schema - Esquema padre. Puede venir envuelto en `optional`, `nullable` o `default`.
 * @param segment - Clave o índice del segmento.
 * @returns El esquema del hijo, o `undefined` si el padre no lo declara.
 */
function childOf(schema: z.core.$ZodType, segment: PropertyKey): z.core.$ZodType | undefined {
  const inner = unwrap(schema);
  if (inner instanceof z.core.$ZodObject && typeof segment === 'string') {
    const shape = inner._zod.def.shape;
    return Object.hasOwn(shape, segment) ? shape[segment] : undefined;
  }
  if (inner instanceof z.core.$ZodArray && typeof segment === 'number') return inner._zod.def.element;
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
function unwrap(schema: z.core.$ZodType): z.core.$ZodType {
  let current = schema;
  while (
    current instanceof z.core.$ZodOptional ||
    current instanceof z.core.$ZodNullable ||
    current instanceof z.core.$ZodDefault
  ) {
    current = current._zod.def.innerType;
  }
  return current;
}
