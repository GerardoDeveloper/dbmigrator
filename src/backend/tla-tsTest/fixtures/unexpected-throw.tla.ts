// Fixture negativo de make test-tla (015 T034, FR-043, SC-013): una acción lanza una excepción en un estado alcanzable.
// No hay invariante violado ni deadlock (reset siempre vuelve al inicio), así que sin -strictThrows tla-ts toma la
// excepción como un paso que no ocurre y devolvería 0. Con -strictThrows tiene que devolver 14 (assert violado); si
// devuelve otra cosa, el corredor dejó de detectar excepciones y make verify falla. No modela ningún diseño del producto.
const LIMIT = 2;

let count = 0;

// Suma uno; al llegar al tope lanza, como lo haría un caso que el diseño no previó.
export const increment = (): void => {
  if (count === LIMIT) throw new Error('count is already at its limit');
  count += 1;
};

export const reset = (): void => {
  if (count === 0) return;
  count = 0;
};

// Invariante que se cumple siempre: el fixture falla por la excepción, no por un invariante.
export const withinLimit = (): boolean => count <= LIMIT;
