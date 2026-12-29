// Ejemplo de la prueba de escala (015 T036a (b)): la misma función, primero mal y después bien. Las dos devuelven los
// elementos con clave distinta, en el orden en que aparecen. Las prueba tests/unit/tooling/scale.test.ts.

// Mal: dice O(n), pero busca cada clave recorriendo lo que ya guardó. Con todas las claves distintas llama a `key`
// unas n²/2 veces: O(n²). La prueba de escala la rechaza.
export function uniqueByScan<T>(items: readonly T[], key: (item: T) => string): T[] {
  const unique: T[] = [];
  for (const item of items) {
    const itemKey = key(item);
    if (!unique.some((kept) => key(kept) === itemKey)) {
      unique.push(item);
    }
  }
  return unique;
}

// Bien: O(n) tiempo y O(n) memoria; n = elementos. Un Set guarda las claves vistas y `key` se llama una vez por
// elemento.
export function uniqueBy<T>(items: readonly T[], key: (item: T) => string): T[] {
  const seen = new Set<string>();
  const unique: T[] = [];
  for (const item of items) {
    const itemKey = key(item);
    if (!seen.has(itemKey)) {
      seen.add(itemKey);
      unique.push(item);
    }
  }
  return unique;
}
