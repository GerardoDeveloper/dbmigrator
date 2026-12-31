// Parámetros comunes de las pruebas de propiedades con fast-check (§16.2 técnica 10). Semilla fija: sin ella fast-check
// toma una del reloj y una falla no se puede reproducir (las pruebas son deterministas, §16). No entra en el producto.
import type { Parameters } from 'fast-check';

// Semilla de todas las propiedades. Si una falla, fast-check informa el caso reducido con esta misma semilla.
const PROPERTY_SEED = 20_261_231;

/**
 * Parámetros de `fc.assert` con la semilla fija del proyecto.
 */
export const PROPERTY_PARAMS: Parameters<unknown> = { seed: PROPERTY_SEED };
