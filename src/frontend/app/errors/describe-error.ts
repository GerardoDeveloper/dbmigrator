// Resumen de un error para la consola (001 T014). Qué va y qué no:
// - Va el tipo (`TypeError`, `RangeError`…) y el código numérico de Angular (`NG0100` llega como `code: 100`): alcanzan
//   para ubicar la familia de la falla y son nombres fijos del código, no datos.
// - Va cuántas veces pasó: distingue un error suelto de uno en bucle.
// - NO va el mensaje, la pila ni la causa: el mensaje puede citar rutas, valores de filas o un secreto, y la primera
//   línea de la pila de V8 repite el mensaje. Hasta que exista el canal al backend (001 T045), el detalle se reproduce
//   con las herramientas de desarrollo, no se copia a la consola de una app instalada.

// Un tipo de error es un identificador corto. Cualquier otra cosa en `name` podría ser texto arbitrario.
const ERROR_KIND = /^[A-Za-z][A-Za-z0-9]{0,39}$/;
// Kind cuando el valor no es un error o su `name` no es un identificador.
const UNKNOWN_KIND = 'Error';

/**
 * Arma la línea de diagnóstico de un error sin atrapar: `dbm: unhandled error kind=… code=… count=n`.
 *
 * Contrato: la línea nunca lleva el mensaje, la pila ni la causa. Quien la lee ubica la familia de la falla y si se
 * repite; el detalle se reproduce con las herramientas de desarrollo.
 *
 * Errores: puede lanzar si `name` o `code` son getters que fallan. `AppErrorHandler` atrapa ese caso y deja de manejar.
 *
 * Complejidad: O(1) tiempo y memoria; el patrón de `errorKind` acota `name` a 40 caracteres.
 *
 * @param error - Lo que se lanzó (puede no ser un `Error`).
 * @param occurrences - Ocurrencias desde el arranque, contando esta. Quien llama pasa `1` si lo hace fuera del manejador.
 * @returns La línea, sin salto de línea final.
 */
export function describeError(error: unknown, occurrences: number): string {
  return `dbm: unhandled error kind=${errorKind(error)} code=${errorCode(error)} count=${String(occurrences)}`;
}

/**
 * Tipo del error para la línea de diagnóstico.
 *
 * Para objetos devuelve `name` si cumple `^[A-Za-z][A-Za-z0-9]{0,39}$`; si no, `Error`. Para valores que no son objetos
 * devuelve `typeof` (un `throw 'texto'` queda como `kind=string`, nunca con el texto), y `null` da `object`.
 *
 * Porqué el patrón: `name` puede traer texto arbitrario, y el patrón lo limita a un identificador corto.
 *
 * Errores: `Reflect.get` puede invocar un getter que lance; el error sube a `describeError`.
 *
 * Complejidad: O(1); el patrón acota la longitud.
 *
 * @param error - Lo que se lanzó.
 * @returns Un identificador corto.
 */
function errorKind(error: unknown): string {
  if (typeof error !== 'object' || error === null) {
    return typeof error;
  }
  const name: unknown = Reflect.get(error, 'name');
  return typeof name === 'string' && ERROR_KIND.test(name) ? name : UNKNOWN_KIND;
}

/**
 * Código numérico del error, el que llevan los `RuntimeError` de Angular (`NG0100` llega como `100`).
 *
 * Porqué solo enteros seguros: un código con decimales o fuera de rango no es un código de Angular, y cualquier otro
 * valor podría ser texto libre.
 *
 * Errores: puede lanzar si `code` es un getter que falla; ver `describeError`.
 *
 * Complejidad: O(1).
 *
 * @param error - Lo que se lanzó.
 * @returns El código en decimal, o `-` si no hay un entero seguro.
 */
function errorCode(error: unknown): string {
  if (typeof error !== 'object' || error === null) {
    return '-';
  }
  const code: unknown = Reflect.get(error, 'code');
  return typeof code === 'number' && Number.isSafeInteger(code) ? String(code) : '-';
}
