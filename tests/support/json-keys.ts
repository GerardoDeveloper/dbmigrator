// Claves repetidas en un JSON (001 FR-028): JSON.parse se queda con la última, serde_json (Rust) falla y otros parsers
// se quedan con la primera, así que un vector con una clave repetida significaría cosas distintas en cada lenguaje.
// JSON.parse no avisa, por eso se recorre el texto ya validado por él.

// Caracteres del JSON que cambian el estado del recorrido.
const QUOTE = '"';
const BACKSLASH = '\\';
const OBJECT_OPEN = '{';
const ARRAY_OPEN = '[';
const CLOSERS: ReadonlySet<string> = new Set(['}', ']']);
const COLON = ':';
const WHITESPACE = /\s/u;

/**
 * Busca el final de una cadena JSON.
 *
 * @param text - JSON válido.
 * @param start - Posición de la comilla que la abre.
 * @returns La posición de la comilla que la cierra (o el largo del texto, si no cierra).
 */
function stringEnd(text: string, start: number): number {
  let index = start + 1;
  while (index < text.length && text.charAt(index) !== QUOTE) index += text.charAt(index) === BACKSLASH ? 2 : 1;
  return index;
}

/**
 * Indica si la cadena que termina en `end` es una clave: lo siguiente que no es espacio son los dos puntos.
 *
 * @param text - JSON válido.
 * @param end - Posición de la comilla que cierra la cadena.
 * @returns `true` si es una clave.
 */
function isKey(text: string, end: number): boolean {
  let index = end + 1;
  while (WHITESPACE.test(text.charAt(index))) index += 1;
  return text.charAt(index) === COLON;
}

/**
 * Registra una cadena en el objeto abierto si es una clave.
 *
 * @param keys - Claves ya vistas en el objeto abierto, o `undefined` si lo abierto es un arreglo.
 * @param literal - La cadena tal como está en el JSON, con sus comillas.
 * @param keyed - Si la cadena es una clave.
 * @returns La clave decodificada si ya estaba en el objeto; si no, `undefined` (y la agrega).
 */
function repeatedKey(keys: Set<string> | undefined, literal: string, keyed: boolean): string | undefined {
  if (keys === undefined || !keyed) return undefined;
  const key = String(JSON.parse(literal));
  if (keys.has(key)) return key;
  keys.add(key);
  return undefined;
}

/**
 * Busca la primera clave repetida dentro de un mismo objeto. Compara las claves ya decodificadas, así `"a"` y
 * `"\u0061"` cuentan como la misma.
 *
 * Complejidad: O(c) en tiempo; memoria O(k), c = caracteres del texto, k = claves de los objetos abiertos.
 *
 * @param text - Texto que JSON.parse ya aceptó; con otro texto el resultado no está definido.
 * @returns La primera clave repetida, o `undefined` si no hay.
 */
export function firstDuplicateKey(text: string): string | undefined {
  // Un conjunto por objeto abierto; `undefined` por cada arreglo abierto.
  const open: (Set<string> | undefined)[] = [];
  for (let index = 0; index < text.length; index += 1) {
    const char = text.charAt(index);
    if (char === OBJECT_OPEN) open.push(new Set());
    else if (char === ARRAY_OPEN) open.push(undefined);
    else if (CLOSERS.has(char)) open.pop();
    else if (char === QUOTE) {
      const end = stringEnd(text, index);
      const duplicate = repeatedKey(open.at(-1), text.slice(index, end + 1), isKey(text, end));
      if (duplicate !== undefined) return duplicate;
      index = end;
    }
  }
  return undefined;
}
