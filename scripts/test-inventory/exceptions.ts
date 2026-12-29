// Excepciones explícitas del inventario (§16.7): símbolos de src/ que no necesitan una prueba que los nombre.
// Cada entrada lleva el id exacto («ruta#nombre» o «ruta#Clase.método») y el motivo. Una excepción que ya no
// corresponde a ningún símbolo hace fallar el inventario, para que la lista no quede vieja.
//
// Fuera del inventario por regla, sin entrada acá: tipos, interfaces y enums de solo tipos (no tienen comportamiento),
// constructores, métodos abstractos o sin cuerpo, miembros privados o protegidos (se prueban por la API pública,
// §16.2) y las reexportaciones de un index.ts (se inventaría la declaración original).
/**
 * Una excepción explícita del inventario: un símbolo que no necesita prueba que lo nombre.
 */
export interface InventoryException {
  /** Identificador exacto del símbolo: «ruta#nombre» o «ruta#Clase.método». */
  readonly id: string;
  /** Motivo en texto libre. Vacío o solo espacios hace fallar el inventario. */
  readonly reason: string;
}

/**
 * Lista de excepciones del inventario. Hoy está vacía: todo símbolo de `src/` necesita una prueba.
 *
 * Por qué: una excepción sin símbolo que la respalde queda vieja y se marca como error, así la lista no
 * acumula entradas muertas.
 */
export const INVENTORY_EXCEPTIONS: readonly InventoryException[] = [];
