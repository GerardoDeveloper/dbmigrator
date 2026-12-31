// Puerto del reloj (001 T011, §4.3 D y §16: el tiempo se inyecta para que las pruebas sean deterministas). Lo
// implementan SystemClock en infrastructure/system y FakeClock en las pruebas.

/**
 * Reloj de pared de la app. Patrón: puerto de un Adapter (Art. XVIII), porque el reloj del SO es tecnología externa.
 */
export interface Clock {
  /** Milisegundos enteros desde la época Unix, en UTC. Puede retroceder si el SO ajusta la hora. */
  now(): number;
}
