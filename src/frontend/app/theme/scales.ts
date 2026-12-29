// Escalas del sistema de diseño (010 T004, §27.2): espaciado de 4 px, tipografía Inter en 12/14/16/20/24/32 px, bordes
// de 6 px y anillo de foco de 2 px (§27.8). Son los únicos tamaños permitidos en los componentes: ninguno escribe un
// valor suelto, todos leen la propiedad CSS que sale de acá.

/** Espaciado: sufijo del token (`--dbm-space-<n>`, n = múltiplos de 4 px) → valor. */
export const SPACING: Readonly<Record<string, string>> = {
  '1': '4px',
  '2': '8px',
  '3': '12px',
  '4': '16px',
  '6': '24px',
  '8': '32px',
  '12': '48px',
};

/** Pasos de la escala tipográfica. */
export type SizeStep = 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl';

/**
 * Tamaños de letra de §27.2 en rem (1 rem = 16 px), para que respeten el tamaño de letra del sistema y el zoom.
 * `sm` es el cuerpo de texto.
 */
export const FONT_SIZES: Readonly<Record<SizeStep, string>> = {
  xs: '0.75rem',
  sm: '0.875rem',
  md: '1rem',
  lg: '1.25rem',
  xl: '1.5rem',
  '2xl': '2rem',
};

/** Familia tipográfica: Inter empaquetada con `@fontsource/inter` (sin CDN) y la sans-serif del sistema de respaldo. */
export const FONT_FAMILY = "'Inter', sans-serif";

/** Radio de borde único de §27.2. */
export const RADIUS = '6px';

/** Ancho del anillo de foco de §27.8. */
export const FOCUS_RING_WIDTH = '2px';

// Alto de línea por tamaño, en múltiplos de 4 px para que el texto caiga en la grilla del espaciado.
const LINE_HEIGHTS: Readonly<Record<SizeStep, string>> = {
  xs: '1rem',
  sm: '1.25rem',
  md: '1.5rem',
  lg: '1.75rem',
  xl: '2rem',
  '2xl': '2.5rem',
};

// Pesos empaquetados (la lista styles de angular.json trae 400, 500 y 600): un peso que no está se sintetizaría.
const REGULAR = '400';
const MEDIUM = '500';
const SEMIBOLD = '600';

/** Estilo tipográfico de Material: tamaño de la escala propia y peso. */
interface TypeStyle {
  readonly size: SizeStep;
  readonly weight: string;
}

// Los 15 estilos de la escala tipográfica M3 llevados a la escala de §27.2. Material trae display de 36 a 57 px y
// títulos de 22 px, que no están en la escala: van al tamaño permitido más cercano.
const MATERIAL_TYPE_SCALE: Readonly<Record<string, TypeStyle>> = {
  'display-large': { size: '2xl', weight: SEMIBOLD },
  'display-medium': { size: '2xl', weight: SEMIBOLD },
  'display-small': { size: '2xl', weight: SEMIBOLD },
  'headline-large': { size: '2xl', weight: SEMIBOLD },
  'headline-medium': { size: 'xl', weight: SEMIBOLD },
  'headline-small': { size: 'xl', weight: SEMIBOLD },
  'title-large': { size: 'lg', weight: MEDIUM },
  'title-medium': { size: 'md', weight: MEDIUM },
  'title-small': { size: 'sm', weight: MEDIUM },
  'body-large': { size: 'md', weight: REGULAR },
  'body-medium': { size: 'sm', weight: REGULAR },
  'body-small': { size: 'xs', weight: REGULAR },
  'label-large': { size: 'sm', weight: MEDIUM },
  'label-medium': { size: 'xs', weight: MEDIUM },
  'label-small': { size: 'xs', weight: MEDIUM },
};

// Material resalta algunas etiquetas con un peso «prominente»; el más alto empaquetado es 600.
const PROMINENT_LABELS: ReadonlySet<string> = new Set(['label-large', 'label-medium']);

/**
 * Propiedades tipográficas del sistema de Material (`--mat-sys-<estilo>` abreviada y sus partes).
 *
 * Contrato: cada estilo de Material sale con su forma abreviada (`peso tamaño / alto de línea familia`) y con sus partes
 * (`-font`, `-size`, `-line-height`, `-tracking`, `-weight`). El tamaño siempre sale de `FONT_SIZES`, nunca un valor
 * suelto. Porqué: los componentes de Material leen estas propiedades y no pueden salirse de la escala.
 *
 * @returns Pares nombre de propiedad → valor, en el orden de la escala.
 * Complejidad: O(s); s = estilos de la escala (15, fijo).
 */
export function materialTypography(): [string, string][] {
  const entries: [string, string][] = [];
  for (const [name, style] of Object.entries(MATERIAL_TYPE_SCALE)) {
    const size = FONT_SIZES[style.size];
    const lineHeight = LINE_HEIGHTS[style.size];
    const prefix = `--mat-sys-${name}`;
    entries.push([prefix, `${style.weight} ${size} / ${lineHeight} ${FONT_FAMILY}`]);
    entries.push([`${prefix}-font`, FONT_FAMILY]);
    entries.push([`${prefix}-line-height`, lineHeight]);
    entries.push([`${prefix}-size`, size]);
    entries.push([`${prefix}-tracking`, '0']);
    entries.push([`${prefix}-weight`, style.weight]);
    if (PROMINENT_LABELS.has(name)) {
      entries.push([`${prefix}-weight-prominent`, SEMIBOLD]);
    }
  }
  return entries;
}

/**
 * Esquinas del sistema de Material: todas con el radio único de §27.2, salvo `none` (cuadrada) y `full` (círculo o
 * píldora, que Material usa en controles redondos como el radio o el interruptor).
 *
 * Porqué un radio único: §27.2 fija un solo borde de 6 px, y así un componente de Material no se ve distinto de un
 * átomo propio. Los valores no dependen de datos: la lista es fija.
 *
 * @returns Pares nombre de propiedad → valor.
 * Complejidad: O(1); la lista tiene un tamaño fijo.
 */
export function materialShape(): [string, string][] {
  const r = RADIUS;
  return [
    ['--mat-sys-corner-none', '0'],
    ['--mat-sys-corner-extra-small', r],
    ['--mat-sys-corner-extra-small-top', `${r} ${r} 0 0`],
    ['--mat-sys-corner-small', r],
    ['--mat-sys-corner-medium', r],
    ['--mat-sys-corner-large', r],
    ['--mat-sys-corner-large-top', `${r} ${r} 0 0`],
    ['--mat-sys-corner-large-start', `${r} 0 0 ${r}`],
    ['--mat-sys-corner-large-end', `0 ${r} ${r} 0`],
    ['--mat-sys-corner-extra-large', r],
    ['--mat-sys-corner-extra-large-top', `${r} ${r} 0 0`],
    ['--mat-sys-corner-full', '9999px'],
  ];
}
