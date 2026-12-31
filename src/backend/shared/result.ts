// Result<T,E> (001 T010, §5 «result.ts», arquitectura-y-procesos.md §4.5): los errores esperados se devuelven como
// valor en lugar de lanzarse. Vive en `shared` y no en `lib` porque el renderer también lo ve (Art. II 1.10.1).

/**
 * Resultado de una operación que puede fallar de forma esperada: éxito con `value` o fallo con `error`.
 *
 * Por qué: el discriminante `ok` obliga al llamador a mirar el caso de error antes de leer el valor.
 */
export type Result<T, E> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: E };

/**
 * Construye un resultado exitoso.
 */
export function ok<T>(value: T): Result<T, never> {
  return { ok: true, value };
}

/**
 * Construye un resultado fallido.
 */
export function err<E>(error: E): Result<never, E> {
  return { ok: false, error };
}
