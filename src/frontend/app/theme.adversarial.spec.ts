// Pruebas adversariales del tema (010 T004, §27.2, §27.8, WCAG 2.2 AA): pares de color que una pantalla real usa y
// que theme.spec.ts no cubre (texto propio sobre las superficies de Material: tarjetas, diálogos, menús).
import { describe, expect, it } from 'vitest';

import { resolveColor, themeProperties, type ColorScheme } from './theme';
import { MATERIAL_ROLES, SEMANTIC_ROLES } from './theme/color-roles';

const TEXT_CONTRAST = 4.5;
const COMPONENT_CONTRAST = 3;
const SCHEMES: readonly ColorScheme[] = ['light', 'dark'];
const TEXT_ROLES = ['text', 'text-muted', 'primary', 'success', 'warning', 'danger', 'info'];
const SURFACES = [
  'surface-container-lowest',
  'surface-container-low',
  'surface-container',
  'surface-container-high',
  'surface-container-highest',
  'surface-dim',
  'surface-bright',
];

/**
 * Luminancia relativa WCAG.
 *
 * @param hex - Color #rrggbb.
 * @returns Luminancia.
 */
function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((start) => {
    const c = Number.parseInt(hex.slice(start, start + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Contraste WCAG.
 *
 * @param a - Color.
 * @param b - Color.
 * @returns Relación.
 */
function contrast(a: string, b: string): number {
  const [hi = 0, lo = 0] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe('theme (adversarial): texto propio sobre superficies de Material', () => {
  for (const scheme of SCHEMES) {
    for (const front of TEXT_ROLES) {
      it.each(SURFACES)(`en ${scheme}, --dbm-color-${front} sobre --mat-sys-%s llega a 4,5:1`, (surface) => {
        const ratio = contrast(
          resolveColor(SEMANTIC_ROLES, front, scheme),
          resolveColor(MATERIAL_ROLES, surface, scheme),
        );
        expect(ratio).toBeGreaterThanOrEqual(TEXT_CONTRAST);
      });
    }
    it.each(SURFACES)(`en ${scheme}, el anillo de foco y el borde sobre --mat-sys-%s llegan a 3:1`, (surface) => {
      const back = resolveColor(MATERIAL_ROLES, surface, scheme);
      expect(contrast(resolveColor(SEMANTIC_ROLES, 'focus', scheme), back)).toBeGreaterThanOrEqual(COMPONENT_CONTRAST);
      expect(contrast(resolveColor(SEMANTIC_ROLES, 'border', scheme), back)).toBeGreaterThanOrEqual(COMPONENT_CONTRAST);
    });
    // Un skeleton dentro de una tarjeta o un diálogo: sigue viéndose como componente (§27.4, §27.8).
    it.each(SURFACES)(`en ${scheme}, el skeleton sobre --mat-sys-%s llega a 3:1`, (surface) => {
      const back = resolveColor(MATERIAL_ROLES, surface, scheme);
      expect(contrast(resolveColor(SEMANTIC_ROLES, 'skeleton', scheme), back)).toBeGreaterThanOrEqual(
        COMPONENT_CONTRAST,
      );
    });
    // La pulsación del skeleton va hacia text-muted: ese extremo tampoco baja de 3:1 sobre el fondo.
    it(`en ${scheme}, el extremo de la pulsación del skeleton (text-muted) tiene más contraste que el skeleton`, () => {
      const back = resolveColor(SEMANTIC_ROLES, 'background', scheme);
      const pulse = contrast(resolveColor(SEMANTIC_ROLES, 'text-muted', scheme), back);
      expect(pulse).toBeGreaterThanOrEqual(contrast(resolveColor(SEMANTIC_ROLES, 'skeleton', scheme), back));
    });
  }

  it('ningún valor del tema queda vacío, con undefined ni con NaN', () => {
    const bad = [...themeProperties()].filter(([, value]) => /^\s*$|undefined|NaN/.test(value));
    expect(bad).toEqual([]);
  });
});
