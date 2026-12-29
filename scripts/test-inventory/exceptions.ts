// Excepciones explícitas del inventario (§16.7): símbolos de src/ que no necesitan una prueba que los nombre.
// Cada entrada lleva el id exacto («ruta#nombre» o «ruta#Clase.método») y el motivo. Una excepción que ya no
// corresponde a ningún símbolo hace fallar el inventario, para que la lista no quede vieja.
//
// Fuera del inventario por regla, sin entrada acá: tipos, interfaces y enums de solo tipos (no tienen comportamiento),
// constructores, métodos abstractos o sin cuerpo, miembros privados o protegidos (se prueban por la API pública,
// §16.2) y las reexportaciones de un index.ts (se inventaría la declaración original).
export interface InventoryException {
  readonly id: string;
  readonly reason: string;
}

export const INVENTORY_EXCEPTIONS: readonly InventoryException[] = [];
