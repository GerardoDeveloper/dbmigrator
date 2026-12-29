import { ApplicationInitStatus } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { applyTheme, provideTheme, resolveColor, themeProperties, type ColorScheme } from './theme';
import { MATERIAL_ROLES, SEMANTIC_ROLES, type ColorRoles } from './theme/color-roles';
import { PALETTES, toneOf } from './theme/palettes';
import { FONT_SIZES, RADIUS, SPACING, materialShape, materialTypography } from './theme/scales';

// WCAG 2.2 AA (§27.8): 4,5:1 para texto y 3:1 para componentes y bordes que hacen falta para entender la interfaz.
const TEXT_CONTRAST = 4.5;
const COMPONENT_CONTRAST = 3;
const SCHEMES: readonly ColorScheme[] = ['light', 'dark'];
const ACCENTS = ['primary', 'success', 'warning', 'danger', 'info'];
// 1 rem = 16 px en la escala de §27.2.
const PX_PER_REM = 16;

// Propiedades `--mat-sys-*` que emite `mat.theme()` de Angular Material 22.3.5 (sin el prefijo y sin las 92 de
// tipografía, que se comprueban aparte): el tema propio tiene que cubrir el sistema completo para que ningún componente
// de Material lea una propiedad sin definir.
const MATERIAL_SYSTEM = [
  'background',
  'corner-extra-large',
  'corner-extra-large-top',
  'corner-extra-small',
  'corner-extra-small-top',
  'corner-full',
  'corner-large',
  'corner-large-end',
  'corner-large-start',
  'corner-large-top',
  'corner-medium',
  'corner-none',
  'corner-small',
  'dragged-state-layer-opacity',
  'error',
  'error-container',
  'focus-state-layer-opacity',
  'hover-state-layer-opacity',
  'inverse-on-surface',
  'inverse-primary',
  'inverse-surface',
  'level0',
  'level1',
  'level2',
  'level3',
  'level4',
  'level5',
  'neutral-variant20',
  'neutral10',
  'on-background',
  'on-error',
  'on-error-container',
  'on-primary',
  'on-primary-container',
  'on-primary-fixed',
  'on-primary-fixed-variant',
  'on-secondary',
  'on-secondary-container',
  'on-secondary-fixed',
  'on-secondary-fixed-variant',
  'on-surface',
  'on-surface-variant',
  'on-tertiary',
  'on-tertiary-container',
  'on-tertiary-fixed',
  'on-tertiary-fixed-variant',
  'outline',
  'outline-variant',
  'pressed-state-layer-opacity',
  'primary',
  'primary-container',
  'primary-fixed',
  'primary-fixed-dim',
  'scrim',
  'secondary',
  'secondary-container',
  'secondary-fixed',
  'secondary-fixed-dim',
  'shadow',
  'surface',
  'surface-bright',
  'surface-container',
  'surface-container-high',
  'surface-container-highest',
  'surface-container-low',
  'surface-container-lowest',
  'surface-dim',
  'surface-tint',
  'surface-variant',
  'tertiary',
  'tertiary-container',
  'tertiary-fixed',
  'tertiary-fixed-dim',
];
const MATERIAL_TYPE_STYLES = ['display', 'headline', 'title', 'body', 'label'].flatMap((role) =>
  ['large', 'medium', 'small'].map((size) => `${role}-${size}`),
);
const TYPE_PARTS = ['', '-font', '-line-height', '-size', '-tracking', '-weight'];

/**
 * Luminancia relativa de WCAG de un color `#rrggbb`.
 *
 * @param hex - Color.
 * @returns La luminancia, de 0 a 1.
 */
function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((start) => {
    const channel = Number.parseInt(hex.slice(start, start + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Relación de contraste de WCAG entre dos colores.
 *
 * @param a - Un color.
 * @param b - El otro.
 * @returns La relación, de 1 a 21.
 */
function contrast(a: string, b: string): number {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((high ?? 0) + 0.05) / ((low ?? 0) + 0.05);
}

/**
 * Contraste entre dos roles de una tabla en un esquema.
 *
 * @param roles - Tabla.
 * @param pair - Rol de adelante y rol de fondo.
 * @param scheme - Esquema.
 * @returns La relación.
 */
function pairContrast(roles: ColorRoles, pair: readonly [string, string], scheme: ColorScheme): number {
  return contrast(resolveColor(roles, pair[0], scheme), resolveColor(roles, pair[1], scheme));
}

/**
 * Convierte un tamaño de la escala a píxeles.
 *
 * @param value - Tamaño en `px` o `rem`.
 * @returns Los píxeles.
 */
function toPx(value: string): number {
  return value.endsWith('rem') ? Number.parseFloat(value) * PX_PER_REM : Number.parseFloat(value);
}

describe('theme: contraste de los colores semánticos (§27.2, §27.8)', () => {
  const textPairs: [string, string][] = [
    ...ACCENTS.map((accent): [string, string] => [`on-${accent}`, accent]),
    ...ACCENTS.map((accent): [string, string] => [accent, 'background']),
    ['text', 'background'],
    ['text-muted', 'background'],
  ];
  const componentPairs: [string, string][] = [
    ['border', 'background'],
    ['focus', 'background'],
  ];

  for (const scheme of SCHEMES) {
    it.each(textPairs)(`en ${scheme}, el texto %s sobre %s llega a 4,5:1`, (front, back) => {
      expect(pairContrast(SEMANTIC_ROLES, [front, back], scheme)).toBeGreaterThanOrEqual(TEXT_CONTRAST);
    });

    it.each(componentPairs)(`en ${scheme}, el componente %s sobre %s llega a 3:1`, (front, back) => {
      expect(pairContrast(SEMANTIC_ROLES, [front, back], scheme)).toBeGreaterThanOrEqual(COMPONENT_CONTRAST);
    });
  }
});

describe('theme: contraste del sistema de Material', () => {
  const textPairs: [string, string][] = [
    ['on-primary', 'primary'],
    ['on-primary-container', 'primary-container'],
    ['on-secondary-container', 'secondary-container'],
    ['on-error', 'error'],
    ['on-error-container', 'error-container'],
    ['on-surface', 'surface'],
    ['on-surface-variant', 'surface'],
    ['on-surface', 'surface-container-highest'],
    ['primary', 'surface'],
    ['inverse-on-surface', 'inverse-surface'],
  ];

  for (const scheme of SCHEMES) {
    it.each(textPairs)(`en ${scheme}, %s sobre %s llega a 4,5:1`, (front, back) => {
      expect(pairContrast(MATERIAL_ROLES, [front, back], scheme)).toBeGreaterThanOrEqual(TEXT_CONTRAST);
    });

    it(`en ${scheme}, el contorno de Material sobre la superficie llega a 3:1`, () => {
      expect(pairContrast(MATERIAL_ROLES, ['outline', 'surface'], scheme)).toBeGreaterThanOrEqual(COMPONENT_CONTRAST);
    });
  }

  it('usa los mismos colores que los tokens propios para primary, error y el fondo', () => {
    for (const scheme of SCHEMES) {
      expect(resolveColor(MATERIAL_ROLES, 'primary', scheme)).toBe(resolveColor(SEMANTIC_ROLES, 'primary', scheme));
      expect(resolveColor(MATERIAL_ROLES, 'error', scheme)).toBe(resolveColor(SEMANTIC_ROLES, 'danger', scheme));
      expect(resolveColor(MATERIAL_ROLES, 'surface', scheme)).toBe(resolveColor(SEMANTIC_ROLES, 'background', scheme));
    }
  });
});

describe('theme: tokens de §27.2', () => {
  it('el espaciado es la escala de 4 px: 4, 8, 12, 16, 24, 32 y 48', () => {
    expect(Object.values(SPACING).map(toPx)).toEqual([4, 8, 12, 16, 24, 32, 48]);
    for (const [step, value] of Object.entries(SPACING)) {
      expect(toPx(value)).toBe(Number(step) * 4);
    }
  });

  it('los tamaños de letra son 12, 14, 16, 20, 24 y 32 px, con 14 de cuerpo', () => {
    expect(Object.values(FONT_SIZES).map(toPx)).toEqual([12, 14, 16, 20, 24, 32]);
    expect(themeProperties().get('--mat-sys-body-medium-size')).toBe(FONT_SIZES.sm);
  });

  it('toda la tipografía de Material cae en la escala, con Inter', () => {
    const allowed = new Set(Object.values(FONT_SIZES));
    const sizes = materialTypography().filter(([name]) => name.endsWith('-size'));

    expect(sizes).toHaveLength(MATERIAL_TYPE_STYLES.length);
    for (const [, size] of sizes) {
      expect(allowed.has(size)).toBe(true);
    }
    expect(themeProperties().get('--mat-sys-body-medium-font')).toContain('Inter');
  });

  it('el borde es de 6 px y las esquinas de Material lo usan, salvo none y full', () => {
    expect(RADIUS).toBe('6px');
    const corners = new Map(materialShape());

    expect(corners.get('--mat-sys-corner-small')).toBe(RADIUS);
    expect(corners.get('--mat-sys-corner-large-top')).toBe('6px 6px 0 0');
    expect(corners.get('--mat-sys-corner-none')).toBe('0');
  });

  it('cubre el sistema completo de Material: colores, forma, elevación, estados y tipografía', () => {
    const names = themeProperties();
    const typography = MATERIAL_TYPE_STYLES.flatMap((style) => TYPE_PARTS.map((part) => `${style}${part}`));
    const missing = [...MATERIAL_SYSTEM, ...typography].filter((name) => !names.has(`--mat-sys-${name}`));

    expect(missing).toEqual([]);
    expect(names.has('--mat-sys-label-large-weight-prominent')).toBe(true);
  });

  it('cada color cambia entre claro y oscuro con light-dark(), salvo los fijos de los dos esquemas', () => {
    const background = themeProperties().get('--dbm-color-background');

    expect(background).toBe(`light-dark(${toneOf('neutral', 98)}, ${toneOf('neutral', 6)})`);
    expect(themeProperties().get('--mat-sys-scrim')).toBe('#000000');
  });

  it('todos los colores de las paletas son #rrggbb', () => {
    for (const palette of Object.values(PALETTES)) {
      for (const color of Object.values(palette)) {
        expect(color).toMatch(/^#[0-9a-f]{6}$/);
      }
    }
  });

  it('solo emite propiedades --dbm-* y --mat-sys-*', () => {
    for (const name of themeProperties().keys()) {
      expect(name).toMatch(/^--(dbm|mat-sys)-/);
    }
  });
});

describe('theme: errores del tema', () => {
  it('resolveColor rechaza un rol que no existe', () => {
    expect(() => resolveColor(SEMANTIC_ROLES, 'no-existe', 'light')).toThrow(RangeError);
  });

  it('toneOf rechaza un tono que la paleta no trae', () => {
    expect(() => toneOf('primary', 55)).toThrow(/no tiene el tono 55/);
  });
});

describe('theme: aplicación', () => {
  it('applyTheme fija cada propiedad del tema una vez y aplicarlo de nuevo deja lo mismo', () => {
    const applied = new Map<string, string>();
    const target = {
      setProperty: (name: string, value: string | null): void => {
        applied.set(name, value ?? '');
      },
    };

    applyTheme(target);
    const first = new Map(applied);
    applyTheme(target);

    expect(applied).toEqual(first);
    expect(applied).toEqual(new Map(themeProperties()));
  });

  it('provideTheme aplica el tema sobre <html> al arrancar', async () => {
    document.documentElement.removeAttribute('style');
    TestBed.configureTestingModule({ providers: [provideTheme()] });
    await TestBed.inject(ApplicationInitStatus).donePromise;

    const style = document.documentElement.style;
    expect(style.getPropertyValue('--dbm-radius')).toBe(RADIUS);
    expect(style.getPropertyValue('--dbm-space-4')).toBe('16px');
  });
});
