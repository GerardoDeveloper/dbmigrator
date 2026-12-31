// Tareas en curso con tope dentro de `core` (012 FR-001, FR-005, FR-008): `tryAdmit` arranca la tarea si hay lugar y,
// con el tope lleno, la rechaza sin esperar. Nunca bloquea a quien llama: la escucha del canal del shell sigue leyendo
// y ve un `Shutdown` o el cierre de stdin aunque todas las tareas estén trabadas. La memoria queda acotada por el tope.

/**
 * Cupo de tareas en curso con tope. Rechaza las tareas que excedan el tope en vez de encolarlas.
 *
 * Porqué: `core` necesita acotar cuántos pedidos atiende a la vez sin frenar la lectura del shell. Un cupo que espera
 * dejaría sin leer el canal, y `core` no vería el `Shutdown` ni el cierre de stdin.
 *
 * Complejidad: O(1) tiempo por admisión; memoria O(limit), con `limit` fijo al crear el cupo.
 */
export class RequestSlots {
  readonly #limit: number;
  readonly #running = new Set<Promise<void>>();

  /**
   * Fija el tope de tareas que pueden correr a la vez.
   *
   * Errores: lanza `RangeError` si `limit` no es un entero seguro mayor o igual a 1. Es un error de configuración, no un
   * caso esperado.
   *
   * Efectos: ninguno; no programa tareas.
   *
   * @param limit - Cantidad máxima de tareas en curso. Entero mayor o igual a 1.
   * @throws {RangeError} Si `limit` no cumple el rango.
   */
  constructor(limit: number) {
    if (!Number.isSafeInteger(limit) || limit < 1) throw new RangeError('RequestSlots: el tope es un entero positivo');
    this.#limit = limit;
  }

  /**
   * Arranca `task` si hay un lugar libre; si no lo hay, la rechaza sin esperar.
   *
   * Contrato: `task` se llama en el mismo momento, de forma síncrona, y no debe rechazar: quien la escribe maneja su
   * propio resultado. Al terminar (con éxito o no) libera su lugar. Una admisión rechazada no llama a `task`.
   *
   * Errores: no lanza por el tope lleno. Si `task` lanza de forma síncrona, la excepción sale de este método y no se
   * reserva lugar.
   *
   * Efectos: ninguno de E/S propia; lo que haga `task` corre en el proceso. Complejidad: O(1) tiempo y memoria.
   *
   * @param task - Tarea a correr. No debe rechazar.
   * @returns `true` si la tarea quedó admitida; `false` si el tope está lleno.
   */
  tryAdmit(task: () => Promise<void>): boolean {
    if (this.#running.size >= this.#limit) return false;
    const running: Promise<void> = task().finally(() => {
      this.#running.delete(running);
    });
    this.#running.add(running);
    return true;
  }

  /**
   * Espera a que terminen todas las tareas admitidas hasta el momento de la llamada.
   *
   * Porqué: `core` la usa al cerrar, después de cancelar los pedidos, para no salir con respuestas a medias. Las tareas
   * admitidas después de llamarla no se esperan.
   *
   * Errores: no lanza, porque las tareas no rechazan (ver `tryAdmit`).
   *
   * Efectos: ninguno. Complejidad: O(k) tiempo, k = tareas en curso (como mucho el tope); O(1) memoria extra.
   */
  async settled(): Promise<void> {
    await Promise.all(this.#running);
  }
}
