// Roles de color del tema (010 T004, §27.2): qué tono de qué paleta usa cada rol en el esquema claro y en el oscuro.
// Dos tablas con la misma forma: la de los colores semánticos propios (`--dbm-color-*`, los únicos que usan los
// componentes de DBMigrator) y la del sistema de Angular Material (`--mat-sys-*`, los que leen sus componentes). Los
// tonos de Material son los de su esquema M3 (Angular Material 22.3.5, `md-sys-color-values-light/dark`), así sus
// componentes se ven como los diseñó; terciario usa la paleta primaria, como el tema por defecto de Material.
import type { PaletteName } from './palettes';

/** Tono de una paleta en cada esquema. */
export interface ToneRule {
  readonly palette: PaletteName;
  readonly light: number;
  readonly dark: number;
}

/** Tabla de roles: nombre del rol (sin prefijo) → regla de tono. */
export type ColorRoles = Readonly<Record<string, ToneRule>>;

/**
 * Arma una regla de tono.
 *
 * Porqué una función y no un literal: cada rol queda en una línea, y la paleta y sus dos tonos viajan juntos. No valida
 * el tono: si no existe en la paleta, `toneOf` lanza `RangeError` al resolver el color (en el arranque, no en runtime).
 *
 * @param palette - Paleta del rol.
 * @param light - Tono en el esquema claro.
 * @param dark - Tono en el esquema oscuro.
 * @returns La regla.
 */
function rule(palette: PaletteName, light: number, dark: number): ToneRule {
  return { palette, light, dark };
}

// Tonos de los roles de acento, iguales para todas las paletas: el rol es 40/80 y el texto sobre el rol 100/20, así el
// par cumple 4,5:1 en los dos esquemas (lo comprueba theme.spec.ts).
const ROLE_LIGHT = 40;
const ROLE_DARK = 80;
const ON_ROLE_LIGHT = 100;
const ON_ROLE_DARK = 20;

/**
 * Colores semánticos de §27.2: un rol y su texto encima para cada acento, más los neutros de texto, fondo y bordes.
 * `focus` es el anillo de foco de §27.8 (2 px de `primary`).
 */
export const SEMANTIC_ROLES: ColorRoles = {
  primary: rule('primary', ROLE_LIGHT, ROLE_DARK),
  'on-primary': rule('primary', ON_ROLE_LIGHT, ON_ROLE_DARK),
  success: rule('success', ROLE_LIGHT, ROLE_DARK),
  'on-success': rule('success', ON_ROLE_LIGHT, ON_ROLE_DARK),
  warning: rule('warning', ROLE_LIGHT, ROLE_DARK),
  'on-warning': rule('warning', ON_ROLE_LIGHT, ON_ROLE_DARK),
  danger: rule('danger', ROLE_LIGHT, ROLE_DARK),
  'on-danger': rule('danger', ON_ROLE_LIGHT, ON_ROLE_DARK),
  info: rule('info', ROLE_LIGHT, ROLE_DARK),
  'on-info': rule('info', ON_ROLE_LIGHT, ON_ROLE_DARK),
  background: rule('neutral', 98, 6),
  text: rule('neutral', 10, 90),
  'text-muted': rule('neutralVariant', 30, 80),
  border: rule('neutralVariant', 50, 60),
  // Bloque del skeleton de carga (§27.4). Llega a 3:1 sobre el fondo y las superficies, como un componente (§27.8): en
  // los primeros 2 s es lo único que muestra que la vista está cargando.
  skeleton: rule('neutralVariant', 50, 60),
  focus: rule('primary', ROLE_LIGHT, ROLE_DARK),
};

/** Esquema de color M3 de Angular Material, con los tonos de su tema por defecto. */
export const MATERIAL_ROLES: ColorRoles = {
  background: rule('neutral', 98, 6),
  error: rule('danger', 40, 80),
  'error-container': rule('danger', 90, 30),
  'inverse-on-surface': rule('neutral', 95, 20),
  'inverse-primary': rule('primary', 80, 40),
  'inverse-surface': rule('neutral', 20, 90),
  'on-background': rule('neutral', 10, 90),
  'on-error': rule('danger', 100, 20),
  'on-error-container': rule('danger', 30, 90),
  'on-primary': rule('primary', 100, 20),
  'on-primary-container': rule('primary', 30, 90),
  'on-primary-fixed': rule('primary', 10, 10),
  'on-primary-fixed-variant': rule('primary', 30, 30),
  'on-secondary': rule('secondary', 100, 20),
  'on-secondary-container': rule('secondary', 30, 90),
  'on-secondary-fixed': rule('secondary', 10, 10),
  'on-secondary-fixed-variant': rule('secondary', 30, 30),
  'on-surface': rule('neutral', 10, 90),
  'on-surface-variant': rule('neutralVariant', 30, 90),
  'on-tertiary': rule('primary', 100, 20),
  'on-tertiary-container': rule('primary', 30, 90),
  'on-tertiary-fixed': rule('primary', 10, 10),
  'on-tertiary-fixed-variant': rule('primary', 30, 30),
  outline: rule('neutralVariant', 50, 60),
  'outline-variant': rule('neutralVariant', 80, 30),
  primary: rule('primary', 40, 80),
  'primary-container': rule('primary', 90, 30),
  'primary-fixed': rule('primary', 90, 90),
  'primary-fixed-dim': rule('primary', 80, 80),
  scrim: rule('neutral', 0, 0),
  secondary: rule('secondary', 40, 80),
  'secondary-container': rule('secondary', 90, 30),
  'secondary-fixed': rule('secondary', 90, 90),
  'secondary-fixed-dim': rule('secondary', 80, 80),
  shadow: rule('neutral', 0, 0),
  surface: rule('neutral', 98, 6),
  'surface-bright': rule('neutral', 98, 24),
  'surface-container': rule('neutral', 94, 12),
  'surface-container-high': rule('neutral', 92, 17),
  'surface-container-highest': rule('neutral', 90, 22),
  'surface-container-low': rule('neutral', 96, 10),
  'surface-container-lowest': rule('neutral', 100, 4),
  'surface-dim': rule('neutral', 87, 6),
  'surface-tint': rule('primary', 40, 80),
  'surface-variant': rule('neutralVariant', 90, 30),
  tertiary: rule('primary', 40, 80),
  'tertiary-container': rule('primary', 90, 30),
  'tertiary-fixed': rule('primary', 90, 90),
  'tertiary-fixed-dim': rule('primary', 80, 80),
  // Fijos en los dos esquemas: Material los usa para la sombra de algunos componentes.
  neutral10: rule('neutral', 10, 10),
  'neutral-variant20': rule('neutralVariant', 20, 20),
};
