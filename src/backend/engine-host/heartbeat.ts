// Latido de `engine` (012 T002, 001 T019, §15.4): un `Heartbeat` al arrancar y después cada 2 s, para que `core` sepa
// que el proceso sigue vivo (30 s sin latido = colgado lo decide el supervisor de 001 T025 (b)). El temporizador se
// inyecta, así las pruebas avanzan el tiempo sin dormir.

/** Período del latido (§15.4). */
export const HEARTBEAT_INTERVAL_MS = 2_000;

/** Temporizador repetitivo: llama a `tick` cada `periodMs` hasta que se cancela. */
export type RepeatingTimer = (periodMs: number, tick: () => void) => { cancel(): void };

/** Latido en marcha; `stop` lo frena y es idempotente. */
export interface Heartbeat {
  stop(): void;
}

/**
 * Arranca el latido: envía uno ya y después uno por cada período de `HEARTBEAT_INTERVAL_MS`.
 *
 * Porqué: el primer latido sale sin esperar 2 s, para que `core` sepa que el proceso vive. El temporizador se inyecta:
 * las pruebas avanzan el tiempo sin dormir.
 *
 * Errores: si `beat` lanza en el primer latido, la excepción sale de esta función y no se crea el temporizador.
 *
 * Efectos: crea un temporizador a través de `timer`; `beat` corre en cada tic, sin esperar su resultado. Complejidad:
 * O(1) tiempo y memoria.
 *
 * @param timer - Temporizador repetitivo; en producción, `systemRepeatingTimer`.
 * @param beat - Función que envía un latido.
 * @returns El latido en marcha; `stop` cancela el temporizador.
 */
export function startHeartbeat(timer: RepeatingTimer, beat: () => void): Heartbeat {
  beat();
  const handle = timer(HEARTBEAT_INTERVAL_MS, beat);
  return {
    /**
     * Cancela el temporizador. Llamarla de nuevo no hace nada, siempre que el `cancel` del temporizador sea idempotente.
     */
    stop: () => {
      handle.cancel();
    },
  };
}

/**
 * Temporizador de producción: un `setInterval` del proceso.
 *
 * Efectos: crea un intervalo del sistema. Complejidad: O(1) tiempo y memoria.
 *
 * @param periodMs - Período en milisegundos.
 * @param tick - Función que se llama en cada período.
 * @returns Handle con `cancel`, que corta el intervalo.
 */
export const systemRepeatingTimer: RepeatingTimer = (periodMs, tick) => {
  const handle = setInterval(tick, periodMs);
  return {
    /** Corta el intervalo con `clearInterval`. */
    cancel: () => {
      clearInterval(handle);
    },
  };
};
