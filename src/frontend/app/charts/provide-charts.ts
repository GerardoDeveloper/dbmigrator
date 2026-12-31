import type { Provider } from '@angular/core';
import type { BarSeriesOption } from 'echarts/charts';
import type { GridComponentOption } from 'echarts/components';
import type { ComposeOption, EChartsInitOpts } from 'echarts/core';
import { provideEchartsCore } from 'ngx-echarts';

/** Opciones de un gráfico con los módulos registrados en echarts-setup.ts. */
export type ChartOptions = ComposeOption<BarSeriesOption | GridComponentOption>;

/** Opciones de arranque de todo gráfico: renderizador SVG, el único registrado. */
export const CHART_INIT_OPTIONS: EChartsInitOpts = { renderer: 'svg' };

/**
 * Configura `ngx-echarts` (010 NC-010.1) con ECharts cargado en diferido.
 *
 * Porqué una función que importa: `ngx-echarts` llama a `init` del módulo que devuelve la promesa, así el chunk de
 * ECharts (echarts-setup.ts) se descarga recién cuando la primera vista dibuja un gráfico y no entra en el arranque.
 *
 * Dónde va: en `providers` del componente que dibuja gráficos (la página de una feature, o la demo de la galería), no
 * en la raíz de la app: así la configuración vive con quien la usa y las vistas sin gráficos no la cargan.
 *
 * @returns El proveedor para `providers` de un componente.
 */
export function provideCharts(): Provider {
  return provideEchartsCore({ echarts: () => import('./echarts-setup') });
}
