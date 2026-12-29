// Tema de DBMigrator (010 T004, §27.2): dueño de los tokens de diseño y del tema de Angular Material. Todo sale como
// propiedades CSS personalizadas sobre <html>, en dos familias: `--dbm-*` (los tokens propios, los únicos que leen los
// componentes de DBMigrator) y `--mat-sys-*` (el sistema que leen los componentes de Material).
//
// Claro y oscuro según el sistema: cada color es `light-dark(claro, oscuro)` y `styles.css` declara
// `color-scheme: light dark`, así el navegador elige solo con `prefers-color-scheme` y cambia en vivo, sin JavaScript.
//
// Por qué por CSSOM (`style.setProperty`) y no con un `<style>` generado: una CSP sin `unsafe-inline` bloquea los
// `<style>` sin nonce y los atributos `style` del HTML, pero no las propiedades que se fijan desde el CSSOM.
import { DOCUMENT, inject, provideAppInitializer, type EnvironmentProviders } from '@angular/core';

import { MATERIAL_ROLES, SEMANTIC_ROLES, type ColorRoles } from './theme/color-roles';
import { toneOf } from './theme/palettes';
import {
  FOCUS_RING_WIDTH,
  FONT_FAMILY,
  FONT_SIZES,
  RADIUS,
  SPACING,
  materialShape,
  materialTypography,
} from './theme/scales';

/** Esquema de color. */
export type ColorScheme = 'light' | 'dark';

/** Destino donde se aplican las propiedades: el `style` de <html> en la app, un doble en las pruebas. */
export type ThemeTarget = Pick<CSSStyleDeclaration, 'setProperty'>;

// Sombras de Material por nivel de elevación. §27.2: solo los elementos flotantes (modales, menús) usan sombra, y son
// los componentes de Material que las piden; los propios no leen estas propiedades.
const ELEVATION: readonly string[] = [
  '0px 0px 0px 0px rgba(0, 0, 0, 0.2), 0px 0px 0px 0px rgba(0, 0, 0, 0.14), 0px 0px 0px 0px rgba(0, 0, 0, 0.12)',
  '0px 2px 1px -1px rgba(0, 0, 0, 0.2), 0px 1px 1px 0px rgba(0, 0, 0, 0.14), 0px 1px 3px 0px rgba(0, 0, 0, 0.12)',
  '0px 3px 3px -2px rgba(0, 0, 0, 0.2), 0px 3px 4px 0px rgba(0, 0, 0, 0.14), 0px 1px 8px 0px rgba(0, 0, 0, 0.12)',
  '0px 3px 5px -1px rgba(0, 0, 0, 0.2), 0px 6px 10px 0px rgba(0, 0, 0, 0.14), 0px 1px 18px 0px rgba(0, 0, 0, 0.12)',
  '0px 5px 5px -3px rgba(0, 0, 0, 0.2), 0px 8px 10px 1px rgba(0, 0, 0, 0.14), 0px 3px 14px 2px rgba(0, 0, 0, 0.12)',
  '0px 7px 8px -4px rgba(0, 0, 0, 0.2), 0px 12px 17px 2px rgba(0, 0, 0, 0.14), 0px 5px 22px 4px rgba(0, 0, 0, 0.12)',
];

// Opacidad de la capa de estado de Material (hover, foco, presión, arrastre): los valores de su tema por defecto.
const STATE_LAYERS: readonly [string, string][] = [
  ['--mat-sys-hover-state-layer-opacity', '0.08'],
  ['--mat-sys-focus-state-layer-opacity', '0.12'],
  ['--mat-sys-pressed-state-layer-opacity', '0.12'],
  ['--mat-sys-dragged-state-layer-opacity', '0.16'],
];

/**
 * Resuelve un rol de color a su valor `#rrggbb` en un esquema.
 *
 * @param roles - Tabla de roles.
 * @param role - Rol, sin prefijo.
 * @param scheme - Esquema.
 * @returns El color.
 * @throws {RangeError} Si el rol no existe o su paleta no trae el tono.
 */
export function resolveColor(roles: ColorRoles, role: string, scheme: ColorScheme): string {
  const rule = roles[role];
  if (rule === undefined) {
    throw new RangeError(`El rol de color ${role} no existe`);
  }
  return toneOf(rule.palette, rule[scheme]);
}

/**
 * Propiedades de color de una tabla de roles, cada una como `light-dark(claro, oscuro)`.
 *
 * @param prefix - Prefijo de la propiedad (`--dbm-color-` o `--mat-sys-`).
 * @param roles - Tabla de roles.
 * @returns Pares nombre de propiedad → valor.
 * Complejidad: O(r); r = roles de la tabla.
 */
function colorProperties(prefix: string, roles: ColorRoles): [string, string][] {
  return Object.keys(roles).map((role) => {
    const light = resolveColor(roles, role, 'light');
    const dark = resolveColor(roles, role, 'dark');
    return [`${prefix}${role}`, light === dark ? light : `light-dark(${light}, ${dark})`];
  });
}

/**
 * Propiedades de una escala con nombre: `<prefijo><paso>` → valor.
 *
 * @param prefix - Prefijo de la propiedad.
 * @param scale - Escala.
 * @returns Pares nombre de propiedad → valor.
 */
function scaleProperties(prefix: string, scale: Readonly<Record<string, string>>): [string, string][] {
  return Object.entries(scale).map(([step, value]) => [`${prefix}${step}`, value]);
}

/**
 * Todas las propiedades CSS del tema: tokens propios y sistema de Material.
 *
 * @returns Mapa nombre de propiedad → valor, sin repetidos.
 * @throws {RangeError} Si un rol o una escala apunta a un valor que no existe.
 * Complejidad: O(t); t = tokens del tema (unos 200, fijo).
 */
export function themeProperties(): ReadonlyMap<string, string> {
  return new Map<string, string>([
    ...colorProperties('--dbm-color-', SEMANTIC_ROLES),
    ...scaleProperties('--dbm-space-', SPACING),
    ...scaleProperties('--dbm-font-size-', FONT_SIZES),
    ['--dbm-font-family', FONT_FAMILY],
    ['--dbm-radius', RADIUS],
    ['--dbm-focus-ring-width', FOCUS_RING_WIDTH],
    ...colorProperties('--mat-sys-', MATERIAL_ROLES),
    ...materialTypography(),
    ...materialShape(),
    ...ELEVATION.map((shadow, level): [string, string] => [`--mat-sys-level${String(level)}`, shadow]),
    ...STATE_LAYERS,
  ]);
}

/**
 * Aplica el tema sobre un destino.
 *
 * @param target - El `style` de <html> (o un doble en las pruebas).
 * Efectos: fija cada propiedad del tema en el destino; aplicarlo dos veces deja el mismo resultado.
 * Complejidad: O(t); t = tokens del tema.
 */
export function applyTheme(target: ThemeTarget): void {
  for (const [name, value] of themeProperties()) {
    target.setProperty(name, value);
  }
}

/**
 * Proveedor del tema para `bootstrapApplication`: lo aplica sobre <html> antes del primer dibujo de la app.
 *
 * @returns El proveedor de arranque.
 */
export function provideTheme(): EnvironmentProviders {
  return provideAppInitializer(() => {
    applyTheme(inject(DOCUMENT).documentElement.style);
  });
}
