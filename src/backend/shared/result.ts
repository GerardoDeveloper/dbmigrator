// Result<T,E> (001 T010, §5 «result.ts», arquitectura-y-procesos.md §4.5): los errores esperados se devuelven como
// valor en lugar de lanzarse. Vive en `shared` y no en `lib` porque el renderer también lo ve (Art. II 1.10.1).

/**
 * Resultado de una operación que puede fallar de forma esperada: éxito con `value` o fallo con `error`.
 *
 * Por qué: el discriminante `ok` obliga al llamador a mirar el caso de error antes de leer el valor.
 */
export type Result<T, E> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: E };

/**
 * Construye un resultado exitoso con `value`.
 *
 * @typeParam T - Tipo del valor exitoso.
 * @param value - Valor a devolver. Se guarda por referencia, sin copiarlo ni validarlo.
 * @returns `{ ok: true, value }`. El error es `never`, así que sirve para cualquier `Result<T, E>`.
 *
 * @remarks
 * Efectos: ninguno; función pura. No lanza. Existe para que un caso esperado no use `throw`: el llamador distingue
 * éxito y fallo con el discriminante `ok`.
 */
export function ok<T>(value: T): Result<T, never> {
  return { ok: true, value };
}

/**
 * Construye un resultado fallido con `error`.
 *
 * @typeParam E - Tipo del error esperado.
 * @param error - Motivo del fallo. Puede terminar en un log: no debe llevar secretos ni texto del usuario sin filtrar.
 * @returns `{ ok: false, error }`. El valor es `never`, así que sirve para cualquier `Result<T, E>`.
 *
 * @remarks
 * Efectos: ninguno; función pura. No lanza. El error es un dato y no una excepción: el llamador lo maneja con el mismo
 * `if` que usa para el éxito.
 */
export function err<E>(error: E): Result<never, E> {
  return { ok: false, error };
}
