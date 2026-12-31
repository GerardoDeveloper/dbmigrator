// Entornos de un perfil de conexión (003 NC-003.4, §22.1 como fuente; contratos-zod-principales.md `Environment`):
// fuente única para el dominio y la aplicación. El esquema Zod de los contratos se deriva de esta lista. «Es réplica»
// no es un entorno: es un indicador aparte del perfil.

/**
 * Los cuatro entornos, del menos al más conservador.
 */
export const ENVIRONMENTS = ['development', 'testing', 'staging', 'production'] as const;

/**
 * Un entorno de perfil.
 */
export type Environment = (typeof ENVIRONMENTS)[number];

const ENVIRONMENT_SET: ReadonlySet<unknown> = new Set(ENVIRONMENTS);

/**
 * Indica si `value` es uno de los cuatro entornos. Recibe `unknown` porque sirve para revisar un valor que llegó con el
 * tipo correcto pero sin validar en tiempo de ejecución.
 *
 * Por qué: el tipo `Environment` no existe en tiempo de ejecución, así que un valor de otro origen se confirma acá antes
 * de usarlo como entorno. Solo compara; no convierte ni normaliza el texto (`'Production'` no es `'production'`).
 *
 * @param value - Valor a revisar, de cualquier tipo.
 * @returns `true` si `value` es exactamente uno de `ENVIRONMENTS`; `false` en cualquier otro caso.
 *
 * Complejidad: O(1); búsqueda en un `Set` de cuatro elementos.
 */
export function isEnvironment(value: unknown): value is Environment {
  return ENVIRONMENT_SET.has(value);
}
