// Regla `golden-vector-outside-golden` (001 T054, FR-028): los vectores dorados viven solo en tests/golden/. Un JSON de
// src/, tests/ o scripts/ fuera de esa carpeta que es un juego de vectores (un objeto con la clave `goldenSet`, la marca
// del sobre de tests/golden/golden.schema.json) es una copia: la suite de ese lenguaje dejaría de leer los vectores
// compartidos. Se decide con JSON.parse, no con texto (L-010). Es contra descuidos: un vector escrito dentro del código
// de una prueba no se detecta.
import type { Hit } from './rules.ts';

// Carpeta única de los vectores dorados, relativa a la raíz y con `/`.
const GOLDEN_DIR = 'tests/golden/';

// Clave que marca un juego de vectores en el sobre común.
const GOLDEN_MARKER = 'goldenSet';

// Marca de orden de bytes que dejan algunos editores de Windows (PowerShell 5); JSON.parse la rechaza.
const BOM = '\ufeff';

/**
 * Parsea un JSON sin lanzar.
 *
 * @param text - Texto del archivo, con o sin BOM al principio.
 * @returns El valor, o `undefined` si no es JSON válido (por ejemplo, un tsconfig con comentarios).
 */
function parseJson(text: string): unknown {
  try {
    const value: unknown = JSON.parse(text.startsWith(BOM) ? text.slice(BOM.length) : text);
    return value;
  } catch {
    // Un JSON con comentarios o roto no es un juego de vectores: lo revisan otras herramientas.
    return undefined;
  }
}

/**
 * Informa un juego de vectores dorados guardado fuera de tests/golden/.
 *
 * Complejidad: O(c); c = caracteres del archivo (un parseo).
 *
 * @param path - Ruta del archivo `.json`, relativa a la raíz y con `/`.
 * @param text - Contenido del archivo.
 * @param hit - Informador del archivo.
 */
export function scanGoldenCopy(path: string, text: string, hit: Hit): void {
  if (path.startsWith(GOLDEN_DIR)) return;
  const value = parseJson(text);
  if (typeof value === 'object' && value !== null && Object.hasOwn(value, GOLDEN_MARKER)) {
    hit('golden-vector-outside-golden', 1);
  }
}
