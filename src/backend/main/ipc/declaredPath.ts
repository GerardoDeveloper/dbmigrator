// Ruta de campo que puede cruzar el IPC (001 T031): solo claves que declara el esquema del pedido e índices de
// arreglos. La clave de un registro o una clave desconocida son datos del usuario (pueden ser el secreto mismo), así
// que la ruta se corta ahí. Vale igual para la ruta de un error de Zod y para la que devuelve un handler.
import { z } from 'zod';

// Un índice de arreglo en forma canónica: sin ceros a la izquierda ni signo.
const INDEX = /^(?:0|[1-9][0-9]*)$/u;

/** Complejidad: O(d) en tiempo y memoria; d = segmentos de la ruta. */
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

/** Complejidad: O(n) en tiempo y memoria; n = largo de `fieldPath`. */
export function pathSegments(fieldPath: string): PropertyKey[] {
  // Un segmento con forma de índice se lee como número para que solo valga contra un arreglo.
  return fieldPath.split('.').map((segment) => (INDEX.test(segment) ? Number(segment) : segment));
}

function childOf(schema: z.core.$ZodType, segment: PropertyKey): z.core.$ZodType | undefined {
  const inner = unwrap(schema);
  if (inner instanceof z.core.$ZodObject && typeof segment === 'string') {
    const shape = inner._zod.def.shape;
    return Object.hasOwn(shape, segment) ? shape[segment] : undefined;
  }
  if (inner instanceof z.core.$ZodArray && typeof segment === 'number') return inner._zod.def.element;
  return undefined;
}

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
