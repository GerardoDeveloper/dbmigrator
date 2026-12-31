import { Directive } from '@angular/core';
import { NgxEchartsDirective } from 'ngx-echarts';

import { provideCharts } from './provide-charts';

/**
 * Elemento que dibuja un gráfico de Apache ECharts (010 NC-010.1): `ngx-echarts` con la carga diferida que se cancela
 * si la vista se destruye antes de que llegue ECharts.
 *
 * Patrón: Composición (directiva anfitriona de Angular), porque no traduce ninguna interfaz: reexpone las mismas entradas
 * de `NgxEchartsDirective` con `hostDirectives`, sin heredar ni tocar sus internos, y le suma configuración por vista
 * (la carga cancelable de `provideCharts`) en sus `providers`. Ahí su `DestroyRef` es el de la vista que contiene el
 * gráfico, que se destruye junto con `ngx-echarts`.
 *
 * Uso: `<div dbmChart [options]="…" [theme]="…" [initOpts]="…"></div>`.
 */
@Directive({
  selector: '[dbmChart]',
  hostDirectives: [{ directive: NgxEchartsDirective, inputs: ['options', 'theme', 'initOpts'] }],
  providers: [provideCharts()],
})
export class ChartHost {}
