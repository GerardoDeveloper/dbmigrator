// Paletas tonales del tema (010 T004, §27.2). Los valores son los de las paletas M3 de Angular Material 22.3.5 (MIT):
// azure para primary, cyan para info, green para success, orange para warning y la paleta de error de azure para danger.
// Cada tono es la luminosidad percibida de 0 (negro) a 100 (blanco); los roles de color eligen un tono por esquema en
// color-roles.ts. Solo están los tonos que usa algún rol: sumar un rol que pide otro tono obliga a sumarlo acá, y la
// prueba de theme.spec.ts falla si falta.

/** Paleta tonal: tono (0 a 100) → color hexadecimal `#rrggbb`. */
export type TonalPalette = Readonly<Record<number, string>>;

/** Nombres de las paletas que pueden usar los roles de color. */
export type PaletteName =
  'primary' | 'secondary' | 'neutral' | 'neutralVariant' | 'success' | 'warning' | 'danger' | 'info';

// Tonos que usan los roles de acento (rol, texto sobre el rol, contenedor y texto sobre el contenedor) en los dos esquemas.
const PRIMARY: TonalPalette = {
  10: '#001b3f',
  20: '#002f65',
  30: '#00458f',
  40: '#005cbb',
  80: '#abc7ff',
  90: '#d7e3ff',
  100: '#ffffff',
};

const SECONDARY: TonalPalette = {
  10: '#131c2b',
  20: '#283041',
  30: '#3e4759',
  40: '#565e71',
  80: '#bec6dc',
  90: '#dae2f9',
  100: '#ffffff',
};

// Los neutros llevan más tonos porque de ellos salen las superficies escalonadas de Material.
const NEUTRAL: TonalPalette = {
  0: '#000000',
  4: '#0d0e11',
  6: '#121316',
  10: '#1a1b1f',
  12: '#1f2022',
  17: '#292a2c',
  20: '#2f3033',
  22: '#343537',
  24: '#38393c',
  87: '#dbd9dd',
  90: '#e3e2e6',
  92: '#e9e7eb',
  94: '#efedf0',
  95: '#f2f0f4',
  96: '#f4f3f6',
  98: '#faf9fd',
  100: '#ffffff',
};

const NEUTRAL_VARIANT: TonalPalette = {
  20: '#2d3038',
  30: '#44474e',
  50: '#74777f',
  60: '#8e9099',
  80: '#c4c6d0',
  90: '#e0e2ec',
};

const SUCCESS: TonalPalette = {
  10: '#002200',
  20: '#013a00',
  30: '#015300',
  40: '#026e00',
  80: '#02e600',
  90: '#77ff61',
  100: '#ffffff',
};

const WARNING: TonalPalette = {
  10: '#311300',
  20: '#502400',
  30: '#723600',
  40: '#964900',
  80: '#ffb787',
  90: '#ffdcc7',
  100: '#ffffff',
};

const DANGER: TonalPalette = {
  10: '#410002',
  20: '#690005',
  30: '#93000a',
  40: '#ba1a1a',
  80: '#ffb4ab',
  90: '#ffdad6',
  100: '#ffffff',
};

const INFO: TonalPalette = {
  10: '#002020',
  20: '#003737',
  30: '#004f4f',
  40: '#006a6a',
  80: '#00dddd',
  90: '#00fbfb',
  100: '#ffffff',
};

/** Todas las paletas del tema, por nombre. */
export const PALETTES: Readonly<Record<PaletteName, TonalPalette>> = {
  primary: PRIMARY,
  secondary: SECONDARY,
  neutral: NEUTRAL,
  neutralVariant: NEUTRAL_VARIANT,
  success: SUCCESS,
  warning: WARNING,
  danger: DANGER,
  info: INFO,
};

/**
 * Devuelve el color de un tono de una paleta.
 *
 * @param name - Paleta.
 * @param tone - Tono de 0 a 100.
 * @returns El color `#rrggbb`.
 * Contrato: lee una tabla fija de tonos; no hay E/S ni estado. Por eso el error es de programación (un rol que pide un
 * tono que no se cargó), no un resultado esperado que valga un `Result`.
 * @throws {RangeError} Si la paleta no trae ese tono: es un error del tema, no de los datos, y se corta en el arranque.
 * Complejidad: O(1); la paleta tiene un tamaño fijo.
 */
export function toneOf(name: PaletteName, tone: number): string {
  const color = PALETTES[name][tone];
  if (color === undefined) {
    throw new RangeError(`La paleta ${name} no tiene el tono ${String(tone)}`);
  }
  return color;
}
