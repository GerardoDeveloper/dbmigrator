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
 * Arma la línea de consola de un error sin atrapar.
 *
 * @param error - Lo que se lanzó (puede no ser un `Error`).
 * @param occurrences - Cuántos errores sin atrapar van desde el arranque, contando este.
 * @returns La línea, sin mensaje ni pila.
 */
export function describeError(error: unknown, occurrences: number): string {
  return `dbm: unhandled error kind=${errorKind(error)} code=${errorCode(error)} count=${String(occurrences)}`;
}

/**
 * Tipo del error, o `Error` si no se puede saber sin leer texto libre.
 *
 * @param error - Lo que se lanzó.
 * @returns Un identificador.
 */
function errorKind(error: unknown): string {
  if (typeof error !== 'object' || error === null) {
    return typeof error;
  }
  const name: unknown = Reflect.get(error, 'name');
  return typeof name === 'string' && ERROR_KIND.test(name) ? name : UNKNOWN_KIND;
}

/**
 * Código numérico entero del error (el de los `RuntimeError` de Angular), o `-`.
 *
 * @param error - Lo que se lanzó.
 * @returns El código como texto.
 */
function errorCode(error: unknown): string {
  if (typeof error !== 'object' || error === null) {
    return '-';
  }
  const code: unknown = Reflect.get(error, 'code');
  return typeof code === 'number' && Number.isSafeInteger(code) ? String(code) : '-';
}
