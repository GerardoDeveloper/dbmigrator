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

export function startHeartbeat(timer: RepeatingTimer, beat: () => void): Heartbeat {
  beat();
  const handle = timer(HEARTBEAT_INTERVAL_MS, beat);
  return {
    stop: () => {
      handle.cancel();
    },
  };
}

export const systemRepeatingTimer: RepeatingTimer = (periodMs, tick) => {
  const handle = setInterval(tick, periodMs);
  return {
    cancel: () => {
      clearInterval(handle);
    },
  };
};
