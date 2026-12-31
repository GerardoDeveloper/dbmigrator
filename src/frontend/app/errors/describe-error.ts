// Resumen de un error para la consola (001 T014). Qué va y qué no:
// - Va el tipo, solo si es uno de los tipos conocidos de la lista cerrada (los nativos de JS y `DOMException`), y el
//   código de Angular (`NG0100` llega como `code: 100`) si está en su rango. Son nombres y números fijos del código:
//   cualquier otro valor de `name` o `code` puede ser un dato con forma de identificador o de número, y no se copia.
// - Va cuántas veces pasó: distingue un error suelto de uno en bucle.
// - NO va el mensaje, la pila ni la causa: el mensaje puede citar rutas, valores de filas o un secreto, y la primera
//   línea de la pila de V8 repite el mensaje. Todavía no hay canal al backend: el detalle se reproduce con las
//   herramientas de desarrollo, no se copia a la consola de una app instalada.

// Tipos nativos de error de JavaScript. Un `name` fuera de esta lista no se copia, aunque parezca un identificador.
const NATIVE_KINDS: ReadonlySet<string> = new Set([
  'Error',
  'TypeError',
  'RangeError',
  'ReferenceError',
  'SyntaxError',
  'EvalError',
  'URIError',
  'AggregateError',
]);
// Kind de un `DOMException`, que se reconoce por instancia: su `name` (`AbortError`…) no se copia.
const DOM_EXCEPTION_KIND = 'DOMException';
// Kind cuando el valor es un objeto sin un tipo conocido, o leerlo lanza.
const UNKNOWN_KIND = 'Error';
// Código cuando no hay uno de Angular.
const NO_CODE = '-';
// Mayor código de Angular en valor absoluto: `formatRuntimeError` imprime `NG0` y hasta cuatro cifras.
const ANGULAR_CODE_MAX = 9_999;

/**
 * Arma la línea de diagnóstico de un error sin atrapar: `dbm: unhandled error kind=… code=… count=n`.
 *
 * Contrato: la línea nunca lleva el mensaje, la pila ni la causa, ni un `name` o `code` fuera de las listas cerradas.
 * Quien la lee ubica la familia de la falla y si se repite; el detalle se reproduce con las herramientas de desarrollo.
 *
 * Errores: no lanza, aunque el valor sea hostil (getters que lanzan, Proxy revocado): en ese caso el campo que no se
 * pudo leer queda con su valor fijo.
 *
 * Complejidad: O(1) tiempo y memoria.
 *
 * @param error - Lo que se lanzó (puede no ser un `Error`).
 * @param occurrences - Ocurrencias desde el arranque, contando esta. Quien llama pasa `1` si lo hace fuera del manejador.
 * @returns La línea, sin salto de línea final.
 */
export function describeError(error: unknown, occurrences: number): string {
  if (typeof error !== 'object' || error === null) {
    // Un primitivo o una función: su `typeof`, nunca el valor (un `throw 'texto'` queda como `kind=string`).
    return line(typeof error, NO_CODE, occurrences);
  }
  return line(errorKind(error), errorCode(error), occurrences);
}

/**
 * Da forma a la línea de diagnóstico con sus tres campos.
 *
 * @param kind - Tipo, ya acotado a la lista cerrada o al `typeof`.
 * @param code - Código, ya acotado al rango de Angular, o `-`.
 * @param occurrences - Ocurrencias desde el arranque.
 * @returns La línea.
 */
function line(kind: string, code: string, occurrences: number): string {
  return `dbm: unhandled error kind=${kind} code=${code} count=${String(occurrences)}`;
}

/**
 * Tipo de un objeto lanzado: `DOMException` por instancia, el `name` si está en `NATIVE_KINDS` y `Error` en cualquier
 * otro caso.
 *
 * Porqué la lista cerrada: un `name` con forma de identificador puede ser un dato (una clave de acceso); devolver solo
 * constantes del código garantiza que nada del valor llegue a la consola.
 * Porqué el `catch`: `instanceof` y la lectura de `name` pueden invocar trampas de un Proxy o un getter que lanzan; el
 * contrato de `describeError` es no lanzar, así que esa falla da el valor fijo.
 *
 * Complejidad: O(1).
 *
 * @param error - Objeto lanzado.
 * @returns Un tipo de la lista cerrada.
 */
function errorKind(error: object): string {
  try {
    if (error instanceof DOMException) {
      return DOM_EXCEPTION_KIND;
    }
    const name: unknown = Reflect.get(error, 'name');
    return typeof name === 'string' && NATIVE_KINDS.has(name) ? name : UNKNOWN_KIND;
  } catch {
    return UNKNOWN_KIND;
  }
}

/**
 * Código de Angular de un objeto lanzado (`NG0100` llega como `100`): un entero con valor absoluto hasta
 * `ANGULAR_CODE_MAX`. Angular usa códigos negativos para los errores sin guía; `-0` sale como `0`.
 *
 * Porqué el rango: un número más grande no es un código de Angular y podría ser un dato (un número de tarjeta).
 * Porqué el `catch`: ver `errorKind`.
 *
 * Complejidad: O(1).
 *
 * @param error - Objeto lanzado.
 * @returns El código en decimal, o `-`.
 */
function errorCode(error: object): string {
  try {
    const code: unknown = Reflect.get(error, 'code');
    return typeof code === 'number' && Number.isInteger(code) && Math.abs(code) <= ANGULAR_CODE_MAX
      ? String(code)
      : NO_CODE;
  } catch {
    return NO_CODE;
  }
}
