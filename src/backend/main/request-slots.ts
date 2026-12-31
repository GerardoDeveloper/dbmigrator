// Pedidos del shell en curso dentro de `core` (012 FR-001, FR-005, FR-008): la escucha del canal no espera a que un
// pedido termine, así un `Shutdown` o el cierre de stdin se ven aunque haya un handler lento; pero los pedidos en curso
// tienen tope. Con el tope lleno, `admit` no resuelve hasta que uno termina: la escucha deja de leer la tubería y el
// shell queda frenado por el búfer del SO (contrapresión), sin una cola sin límite en `core`.

export class RequestSlots {
  readonly #limit: number;
  readonly #running = new Set<Promise<void>>();
  #freed: (() => void) | undefined;

  constructor(limit: number) {
    if (!Number.isSafeInteger(limit) || limit < 1) throw new RangeError('RequestSlots: el tope es un entero positivo');
    this.#limit = limit;
  }

  // `task` no debe rechazar: su resultado lo maneja ella misma.
  async admit(task: () => Promise<void>): Promise<void> {
    const running: Promise<void> = task().finally(() => {
      this.#running.delete(running);
      this.#wake();
    });
    this.#running.add(running);
    if (this.#running.size < this.#limit) return;
    await new Promise<void>((resolve) => {
      this.#freed = resolve;
    });
  }

  async settled(): Promise<void> {
    await Promise.all(this.#running);
  }

  #wake(): void {
    const freed = this.#freed;
    this.#freed = undefined;
    freed?.();
  }
}
