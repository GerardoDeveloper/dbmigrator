import { describe, expect, it } from 'vitest';

import { resolveColor } from '../theme';
import { SEMANTIC_ROLES } from '../theme/color-roles';
import { FONT_FAMILY } from '../theme/scales';
import { chartTheme } from './chart-theme';

const SCHEMES = ['light', 'dark'] as const;

describe('chartTheme', () => {
  it.each(SCHEMES)('en %s, las series usan los colores semánticos del tema, en orden', (scheme) => {
    const theme = chartTheme(scheme);

    expect(theme['color']).toEqual(
      ['primary', 'info', 'success', 'warning', 'danger'].map((role) => resolveColor(SEMANTIC_ROLES, role, scheme)),
    );
  });

  it.each(SCHEMES)('en %s, el texto y los ejes salen de los neutros del tema y el fondo es transparente', (scheme) => {
    const theme = chartTheme(scheme);
    const border = resolveColor(SEMANTIC_ROLES, 'border', scheme);

    expect(theme['backgroundColor']).toBe('transparent');
    expect(theme['textStyle']).toEqual({
      color: resolveColor(SEMANTIC_ROLES, 'text', scheme),
      fontFamily: FONT_FAMILY,
    });
    for (const axis of ['categoryAxis', 'valueAxis']) {
      expect(theme[axis]).toMatchObject({
        axisLine: { lineStyle: { color: border } },
        splitLine: { lineStyle: { color: border } },
        axisLabel: { color: resolveColor(SEMANTIC_ROLES, 'text-muted', scheme) },
      });
    }
  });

  it('claro y oscuro dan colores distintos: el tema sigue al esquema', () => {
    expect(chartTheme('light')['color']).not.toEqual(chartTheme('dark')['color']);
  });
});
