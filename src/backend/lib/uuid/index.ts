// Generador de UUID v7 (RFC 9562 §5.7 y §6.2, método 1: contador de largo fijo) con reloj y aleatoriedad inyectados
// (001 T011, 015 FR-042). Módulo genérico: no conoce la app ni guarda estado global; cada generador guarda el suyo.
// Se implementa acá en vez de envolver el paquete `uuid`: su v7 guarda la secuencia monótona en estado del módulo,
// compartido por todo el proceso, y `lib` exige estado inyectado; RFC 9562 v7 son unas decenas de líneas.
//
// Disposición de los 128 bits: 48 de tiempo Unix en milisegundos, 4 de versión (0111), 12 altos del contador (rand_a),
// 2 de variante (10), 30 bajos del contador y 32 aleatorios (rand_b). El contador de 42 bits arranca con un valor
// aleatorio en cada milisegundo nuevo y suma 1 dentro del mismo milisegundo, así los UUID de un generador quedan en
// orden estricto, también como texto.

/**
 * Fuentes que el generador recibe por inyección.
 */
export interface UuidV7Sources {
  /** Milisegundos desde la época Unix, en UTC: entero entre 0 y 2^48 − 1. */
  readonly now: () => number;
  /** Llena `target` con bytes aleatorios criptográficamente seguros. */
  readonly fillRandom: (target: Uint8Array) => void;
}

/**
 * Devuelve un UUID v7 nuevo en forma canónica (minúscula, 8-4-4-4-12).
 */
export type UuidV7Generator = () => string;

const MAX_TIMESTAMP = 2 ** 48 - 1;
const COUNTER_MAX = 2 ** 42 - 1;
const TWO_POW_30 = 2 ** 30;
const TWO_POW_32 = 2 ** 32;
// Bytes aleatorios por UUID: 6 para sembrar el contador (se usan 42 de sus 48 bits) y 4 para el final de rand_b.
const RANDOM_BYTES = 10;
const TAIL_OFFSET = 6;
// Los 10 bits bajos de los dos primeros bytes: con los 32 siguientes completan los 42 del contador.
const SEED_HIGH_MASK = 0x3ff;
// Tercer grupo: el dígito de versión 7 y los 12 bits de rand_a. Cuarto grupo: la variante 10 y los 14 bits altos de
// la parte baja del contador.
const VERSION_GROUP = 0x7000;
const VARIANT_GROUP = 0x8000;
const VARIANT_SHIFT = 16;
const LOW_16_MASK = 0xffff;
const HEX = 16;
const TIME_DIGITS = 12;
const TIME_SPLIT = 8;
const GROUP_DIGITS = 4;
const TAIL_DIGITS = 8;

/**
 * Crea un generador de UUID v7 monótono con su propio estado.
 *
 * Si el reloj retrocede, el generador sigue con el último milisegundo que usó y suma 1 al contador (RFC 9562 §6.2):
 * el orden se mantiene a costa de que el tiempo del UUID quede adelantado hasta que el reloj lo alcance. Si el
 * contador se agota dentro de un milisegundo, pasa al milisegundo siguiente con un contador nuevo.
 *
 * Errores: el generador lanza `RangeError` si `now()` no es un entero entre 0 y 2^48 − 1, o si el contador se agota
 * en el último milisegundo representable. Las dos son fallas del reloj inyectado, no casos esperados.
 *
 * Complejidad: O(1) en tiempo y memoria por UUID; cada generador reusa un único búfer de 10 bytes.
 */
export function createUuidV7Generator(sources: UuidV7Sources): UuidV7Generator {
  const random = new Uint8Array(RANDOM_BYTES);
  const view = new DataView(random.buffer);
  let lastMs = -1;
  let counter = 0;
  return () => {
    const now = checkedTimestamp(sources.now());
    sources.fillRandom(random);
    if (now > lastMs) {
      lastMs = now;
      counter = counterSeed(view);
    } else if (counter < COUNTER_MAX) {
      counter += 1;
    } else {
      lastMs = checkedTimestamp(lastMs + 1);
      counter = counterSeed(view);
    }
    return formatUuid(lastMs, counter, view.getUint32(TAIL_OFFSET));
  };
}

/**
 * Devuelve `ms` si es un tiempo representable en 48 bits; si no, lanza `RangeError`.
 */
function checkedTimestamp(ms: number): number {
  if (!Number.isSafeInteger(ms) || ms < 0 || ms > MAX_TIMESTAMP) {
    throw new RangeError(`UUID v7: el reloj devolvió ${String(ms)}, fuera de 0..2^48-1 milisegundos`);
  }
  return ms;
}

/**
 * Valor inicial del contador: los 42 bits bajos de los primeros 6 bytes aleatorios.
 */
function counterSeed(view: DataView): number {
  return (view.getUint16(0) & SEED_HIGH_MASK) * TWO_POW_32 + view.getUint32(2);
}

/**
 * Escribe el UUID canónico con el tiempo, la versión, el contador, la variante y los 32 bits aleatorios finales.
 */
function formatUuid(ms: number, counter: number, tail: number): string {
  const time = hex(ms, TIME_DIGITS);
  const randA = Math.floor(counter / TWO_POW_30);
  const counterLow = counter % TWO_POW_30;
  const variantGroup = VARIANT_GROUP | (counterLow >>> VARIANT_SHIFT);
  return (
    `${time.slice(0, TIME_SPLIT)}-${time.slice(TIME_SPLIT)}-${hex(VERSION_GROUP | randA, GROUP_DIGITS)}-` +
    `${hex(variantGroup, GROUP_DIGITS)}-${hex(counterLow & LOW_16_MASK, GROUP_DIGITS)}${hex(tail, TAIL_DIGITS)}`
  );
}

/**
 * `value` en hexadecimal minúscula, completado con ceros a la izquierda hasta `digits`.
 */
function hex(value: number, digits: number): string {
  return value.toString(HEX).padStart(digits, '0');
}
