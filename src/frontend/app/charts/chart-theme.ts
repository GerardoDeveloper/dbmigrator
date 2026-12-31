import { resolveColor, type ColorScheme } from '../theme';
import { SEMANTIC_ROLES } from '../theme/color-roles';
import { FONT_FAMILY } from '../theme/scales';

// Roles del tema para las series, en orden: ECharts asigna el primero a la primera serie, y así.
const SERIES_ROLES = ['primary', 'info', 'success', 'warning', 'danger'] as const;

/** Tema de ECharts: el objeto que recibe `init` (ver `ThemeOption` de ECharts). */
export type ChartTheme = Readonly<Record<string, unknown>>;

/**
 * Tema de ECharts con los colores y la tipografía de los tokens del tema (010 FR-001, §27.2), para un esquema.
 *
 * Porqué valores resueltos y no `var(--dbm-…)`: ECharts calcula colores (resaltado, mezcla) y no entiende variables de
 * CSS ni `light-dark()`; quien dibuja el gráfico elige el esquema y pasa el tema que corresponde.
 *
 * @param scheme - Esquema de color.
 * @returns El tema: series en los colores semánticos, texto y ejes en los neutros, fondo transparente.
 */
export function chartTheme(scheme: ColorScheme): ChartTheme {
  /**
   * Color `#rrggbb` de un rol del tema (`primary`, `border`, `text-muted`…) para el esquema de `chartTheme`.
   *
   * Porqué no pasa por `var(--dbm-…)`: ECharts no entiende variables de CSS, así que necesita el valor final.
   *
   * @param role - Nombre del rol en `SEMANTIC_ROLES`.
   * @returns El color resuelto.
   * @throws {RangeError} Si el rol no existe (lo lanza `resolveColor`): es un error de la tabla de roles.
   */
  const color = (role: string): string => resolveColor(SEMANTIC_ROLES, role, scheme);
  const line = { lineStyle: { color: color('border') } };
  const axis = { axisLine: line, axisTick: line, splitLine: line, axisLabel: { color: color('text-muted') } };
  return {
    color: SERIES_ROLES.map(color),
    backgroundColor: 'transparent',
    textStyle: { color: color('text'), fontFamily: FONT_FAMILY },
    categoryAxis: axis,
    valueAxis: axis,
  };
}
