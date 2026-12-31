// Espera cancelable (001 T059, 015 FR-042): termina con el trabajo o con la cancelación de una `AbortSignal`, lo que
// pase primero. Módulo genérico: no conoce la app; lo usa el autorizador de application/policies/ para no quedarse
// colgado esperando a una regla o al registro después de que se cancela la señal.

/** Valor con el que termina la espera cuando la señal se cancela antes que el trabajo. */
export const ABORTED: unique symbol = Symbol('aborted');

/**
 * Espera a `work` hasta que termine o se cancele `signal`, sin dejar una promesa rechazada sin atender.
 *
 * Complejidad: O(1) más lo que tarde `work`.
 */
export async function raceAbort<T>(work: Promise<T>, signal: AbortSignal): Promise<T | typeof ABORTED> {
  let release = (): void => undefined;
  const aborted = new Promise<typeof ABORTED>((resolve) => {
    const onAbort = (): void => {
      resolve(ABORTED);
    };
    // Una señal ya cancelada no vuelve a emitir `abort`.
    if (signal.aborted) {
      onAbort();
      return;
    }
    signal.addEventListener('abort', onAbort, { once: true });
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
