// Redacción de secretos por nombre de clave (001 T045 y T046, 015 FR-042, 003 FR-011): copia un valor tipo JSON y
// reemplaza por un texto fijo el valor de toda clave sensible, a cualquier profundidad. Módulo genérico: no conoce la
// app, ni pino ni los nombres de los campos; quien lo usa le pasa los términos sensibles y el texto de reemplazo.

/** Valor que devuelve la redacción: un árbol tipo JSON, sin funciones ni símbolos. */
export type RedactedValue =
  string | number | boolean | bigint | null | undefined | readonly RedactedValue[] | RedactedRecord;

/** Objeto copiado por la redacción. */
export interface RedactedRecord {
  readonly [key: string]: RedactedValue;
}

/** Reglas de una redacción. */
export interface RedactionRules {
  /** Términos sensibles (`password`, `token`…). Una clave es sensible si, normalizada, contiene alguno. */
  readonly terms: readonly string[];
  /** Texto que reemplaza a un valor sensible, a uno que no se pudo leer y a lo que pasa de `maxDepth`. */
  readonly censor: string;
  /** Profundidad máxima que se copia; más abajo, el valor se reemplaza por `censor`. */
  readonly maxDepth: number;
}

/** Función de redacción: nunca lanza y nunca devuelve el objeto recibido. */
export type Redactor = (value: unknown) => RedactedValue;

/**
 * Arma una función que copia `value` y reemplaza por `rules.censor` el valor de cada clave sensible.
 *
 * Contrato: la comparación no distingue mayúsculas ni separadores (`DB_Password`, `connection-string` y
 * `connectionString` se normalizan igual) y busca el término dentro de la clave, así `accessToken` también es sensible.
 * Mira las claves propias enumerables de texto; las de símbolo, las funciones y los símbolos no se copian. Un ciclo, un
 * getter o un Proxy que lanza y lo que pasa de `maxDepth` quedan como `censor`. Los arreglos se copian elemento por
 * elemento.
 *
 * Porqué: un término dentro de la clave tapa también las variantes (`dbPassword`, `client_secret`); un falso positivo
 * solo esconde un dato de diagnóstico, y un falso negativo filtraría un secreto.
 *
 * Errores: no lanza. Efectos: ninguno; no muta `value`. Complejidad: O(n·t) tiempo y O(n) memoria; n = nodos que se
 * copian, t = suma del largo de los términos.
 *
 * @param rules - Términos sensibles, texto de reemplazo y profundidad máxima.
 * @returns La función de redacción.
 */
export function createRedactor(rules: RedactionRules): Redactor {
  const terms = rules.terms.map(normalize).filter((term) => term.length > 0);
  const context: Context = { terms, censor: rules.censor, maxDepth: rules.maxDepth, ancestors: new Set() };
  return (value) => copy(value, 0, context);
}

// Marca de un valor que no se pudo leer: un símbolo propio, que ningún objeto recibido puede traer como valor igual.
const UNREADABLE: unique symbol = Symbol('unreadable');

interface Context {
  readonly terms: readonly string[];
  readonly censor: string;
  readonly maxDepth: number;
  // Objetos del camino actual: un objeto que se contiene a sí mismo se corta acá, no se recorre sin fin.
  readonly ancestors: Set<object>;
}

/**
 * Dice si un valor redactado es un objeto (no un arreglo ni un primitivo).
 *
 * @param value - Valor que devolvió la redacción.
 * @returns `true` si es un objeto copiado.
 */
export function isRedactedRecord(value: RedactedValue): value is RedactedRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Copia un nodo: los primitivos tal cual, los objetos y arreglos recursivamente; funciones y símbolos no se copian.
 *
 * @param value - Nodo que se copia.
 * @param depth - Profundidad del nodo; la raíz es 0.
 * @param context - Reglas normalizadas y camino actual.
 * @returns La copia redactada.
 */
function copy(value: unknown, depth: number, context: Context): RedactedValue {
  switch (typeof value) {
    case 'string':
    case 'number':
    case 'boolean':
    case 'bigint':
    case 'undefined':
      return value;
    case 'object':
      return value === null ? null : copyNode(value, depth, context);
    default:
      return undefined;
  }
}

/**
 * Copia un objeto o un arreglo, o lo reemplaza por `censor` si es un ciclo, pasa de la profundidad o no se puede leer.
 *
 * @param value - Objeto o arreglo.
 * @param depth - Profundidad del nodo.
 * @param context - Reglas normalizadas y camino actual.
 * @returns La copia redactada.
 */
function copyNode(value: object, depth: number, context: Context): RedactedValue {
  if (depth >= context.maxDepth || context.ancestors.has(value)) return context.censor;
  context.ancestors.add(value);
  try {
    return Array.isArray(value) ? copyArray(value, depth, context) : copyObject(value, depth, context);
  } catch {
    // Un Proxy o un getter que lanza: no se sabe qué hay adentro, así que no sale nada.
    return context.censor;
  } finally {
    context.ancestors.delete(value);
  }
}

/**
 * Copia un arreglo elemento por elemento.
 *
 * @param value - Arreglo recibido.
 * @param depth - Profundidad del arreglo.
 * @param context - Reglas y camino actual.
 * @returns Arreglo nuevo con cada elemento redactado.
 */
function copyArray(value: readonly unknown[], depth: number, context: Context): RedactedValue[] {
  const out: RedactedValue[] = [];
  for (const item of value) out.push(copy(item, depth + 1, context));
  return out;
}

/**
 * Copia las claves propias enumerables de un objeto, con la clave sensible reemplazada por `censor`.
 *
 * Porqué: `Object.fromEntries` crea cada clave como propiedad propia, así una clave `__proto__` queda como dato y no
 * cambia el prototipo de la copia.
 *
 * @param value - Objeto recibido.
 * @param depth - Profundidad del objeto.
 * @param context - Reglas y camino actual.
 * @returns Objeto nuevo.
 */
function copyObject(value: object, depth: number, context: Context): RedactedRecord {
  const entries: [string, RedactedValue][] = [];
  for (const key of Object.keys(value)) {
    if (isSensitive(key, context.terms)) {
      entries.push([key, context.censor]);
      continue;
    }
    const child = readChild(value, key);
    entries.push([key, child === UNREADABLE ? context.censor : copy(child, depth + 1, context)]);
  }
  return Object.fromEntries(entries);
}

/**
 * Lee el valor de una clave sin dejar salir el error de un getter o de un Proxy.
 *
 * @param value - Objeto dueño de la clave.
 * @param key - Clave que se lee.
 * @returns El valor, o `UNREADABLE` si leerlo lanza.
 */
function readChild(value: object, key: string): unknown {
  try {
    return Reflect.get(value, key);
  } catch {
    return UNREADABLE;
  }
}

/**
 * Dice si una clave contiene alguno de los términos sensibles, ya normalizados.
 *
 * @param key - Clave tal como llegó.
 * @param terms - Términos normalizados.
 * @returns `true` si la clave es sensible.
 */
function isSensitive(key: string, terms: readonly string[]): boolean {
  const normalized = normalize(key);
  return terms.some((term) => normalized.includes(term));
}

/**
 * Pasa a minúscula y quita todo lo que no sea letra o dígito ASCII.
 *
 * @param text - Clave o término.
 * @returns Texto normalizado.
 */
function normalize(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]/gu, '');
}
