// Espera cancelable (001 T059, 015 FR-042): termina con el trabajo o con la cancelación de una `AbortSignal`, lo que
// pase primero. Módulo genérico: no conoce la app; lo usa el autorizador de application/policies/ para no quedarse
// colgado esperando a una regla o al registro después de que se cancela la señal.

/** Valor con el que termina la espera cuando la señal se cancela antes que el trabajo. */
export const ABORTED: unique symbol = Symbol('aborted');

/**
 * Espera a `work` hasta que termine o hasta que `signal` se cancele, lo que pase primero.
 *
 * Efectos: agrega un listener de `abort` a `signal` y lo quita al terminar, gane quien gane. No cancela `work`: quien
 * quiera cortarlo le pasa la misma señal. Un rechazo de `work` que llega después de la cancelación se atiende, para que
 * no quede como promesa rechazada sin manejar. Memoria O(1).
 *
 * Por qué: sin quitar el listener, una señal de vida larga acumularía un listener por cada espera.
 *
 * @param work - Trabajo que se espera. Esta función solo deja de esperarlo; no lo interrumpe.
 * @param signal - Señal de cancelación. Si ya está cancelada, la espera termina sin mirar `work`.
 * @returns El valor de `work` si termina primero, o `ABORTED` si gana la cancelación.
 * @throws El mismo error de `work` si su rechazo llega antes que la cancelación.
 *
 * Complejidad: O(1) más lo que tarde `work`.
 */
export async function raceAbort<T>(work: Promise<T>, signal: AbortSignal): Promise<T | typeof ABORTED> {
  /**
   * Quita el listener de `abort` de `signal`. Arranca como no-op y se reemplaza solo si la señal todavía no estaba
   * cancelada, así `finally` lo puede llamar siempre sin comprobar nada.
   */
  let release = (): void => undefined;
  const aborted = new Promise<typeof ABORTED>((resolve) => {
    /**
     * Termina la espera con `ABORTED`. Se registra con `once`: la señal lo llama a lo sumo una vez.
     */
    const onAbort = (): void => {
      resolve(ABORTED);
    };
    // Una señal ya cancelada no vuelve a emitir `abort`.
    if (signal.aborted) {
      onAbort();
      return;
    }
    signal.addEventListener('abort', onAbort, { once: true });
    /**
     * Quita el listener `abort` que `onAbort` dejó en `signal`. Cumple el contrato de no retener la espera después de
     * que termina: la reasignación va después de `addEventListener` porque solo entonces hay un listener que quitar.
     */
    release = (): void => {
      signal.removeEventListener('abort', onAbort);
    };
  });
  try {
    return await Promise.race([work, aborted]);
  } finally {
    release();
    // Si ganó la cancelación, una falla posterior del trabajo ya no importa: se atiende para que no quede suelta.
    void work.catch(() => undefined);
  }
}
