// Tareas en curso con tope dentro de `core` (012 FR-001, FR-005, FR-008): `tryAdmit` arranca la tarea si hay lugar y,
// con el tope lleno, la rechaza sin esperar. Nunca bloquea a quien llama: la escucha del canal del shell sigue leyendo
// y ve un `Shutdown` o el cierre de stdin aunque todas las tareas estén trabadas. La memoria queda acotada por el tope.

export class RequestSlots {
  readonly #limit: number;
  readonly #running = new Set<Promise<void>>();

  constructor(limit: number) {
    if (!Number.isSafeInteger(limit) || limit < 1) throw new RangeError('RequestSlots: el tope es un entero positivo');
    this.#limit = limit;
  }

  // `task` no debe rechazar: su resultado lo maneja ella misma.
  tryAdmit(task: () => Promise<void>): boolean {
    if (this.#running.size >= this.#limit) return false;
    const running: Promise<void> = task().finally(() => {
      this.#running.delete(running);
    });
    this.#running.add(running);
    return true;
  }

  async settled(): Promise<void> {
    await Promise.all(this.#running);
  }
}
