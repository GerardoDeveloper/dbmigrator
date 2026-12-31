import { ChangeDetectionStrategy, Component, computed } from '@angular/core';

import { ChartHost } from '../app/charts/chart-host';
import { chartTheme } from '../app/charts/chart-theme';
import { preferredColorScheme } from '../app/charts/color-scheme';
import { CHART_INIT_OPTIONS, type ChartOptions } from '../app/charts/provide-charts';
import { GALLERY_TEXT } from './gallery-text';

const text = GALLERY_TEXT.chart;
// Filas de ejemplo por tabla, una por categoría de `text.tables`.
const ROWS = [1_250, 980, 3_400, 420];
// Números de los ejes con el formato es-AR (punto de miles), no el de ECharts.
const NUMBER = new Intl.NumberFormat('es-AR');

/** Opciones del gráfico de ejemplo: barras por tabla. */
const OPTIONS: ChartOptions = {
  xAxis: { type: 'category', data: text.tables },
  yAxis: {
    type: 'value',
    axisLabel: {
      /**
       * Formatea un número del eje con el separador de miles de es-AR (punto), no el que pone ECharts por defecto.
       *
       * @param value - Valor del eje.
       * @returns El número con separadores.
       */
      formatter: (value: number) => NUMBER.format(value),
    },
  },
  series: [{ type: 'bar', data: ROWS }],
};

/**
 * Gráfico mínimo de Apache ECharts en la galería (010 T001, NC-010.1): muestra que `ngx-echarts` dibuja con la CSP del
 * WebView, con los colores de los tokens en claro y en oscuro (el tema cambia en vivo con el esquema del sistema).
 *
 * Es solo de la galería: ninguna pantalla de la app usa gráficos todavía. El contenedor es una imagen con nombre
 * (`role="img"` y `aria-label` del catálogo) desde el primer dibujo, antes de que cargue ECharts. No usa el componente
 * ARIA de ECharts: su descripción automática sale en inglés o chino, no en es-AR.
 */
@Component({
  selector: 'dbm-gallery-chart-demo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ChartHost],
  template: `
    <p>{{ text.intro }}</p>
    <div
      dbmChart
      class="chart"
      role="img"
      data-testid="gallery-chart"
      [attr.aria-label]="text.description"
      [options]="options"
      [theme]="theme()"
      [initOpts]="initOpts"
    ></div>
  `,
  styles: `
    /* Sin desbordar mientras ECharts se adapta a un ancho nuevo: lo redibuja con su ResizeObserver, unos 100 ms después. */
    .chart {
      block-size: calc(var(--dbm-space-12) * 5);
      overflow: hidden;
    }
  `,
})
export class ChartDemo {
  /** Textos del gráfico. */
  protected readonly text = text;
  /** Opciones del gráfico. */
  protected readonly options = OPTIONS;
  /** Opciones de arranque: renderizador SVG. */
  protected readonly initOpts = CHART_INIT_OPTIONS;
  private readonly scheme = preferredColorScheme();
  /** Tema de ECharts con los tokens del esquema actual; al cambiar, ngx-echarts vuelve a dibujar el gráfico. */
  protected readonly theme = computed(() => chartTheme(this.scheme()));
}
