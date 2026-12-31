import { Directive } from '@angular/core';
import { NgxEchartsDirective } from 'ngx-echarts';

import { provideCharts } from './provide-charts';

/**
 * Elemento que dibuja un gráfico de Apache ECharts (010 NC-010.1): `ngx-echarts` con la carga diferida que se cancela
 * si la vista se destruye antes de que llegue ECharts.
 *
 * Patrón: Adapter, porque envuelve `NgxEchartsDirective` (como directiva anfitriona, sin tocar sus internos) y le
 * agrega la cancelación que su API no trae. La configuración va en los `providers` de este elemento: su `DestroyRef`
 * es el de la vista que contiene el gráfico, que se destruye junto con `ngx-echarts`.
 *
 * Uso: `<div dbmChart [options]="…" [theme]="…" [initOpts]="…"></div>`.
 */
@Directive({
  selector: '[dbmChart]',
  hostDirectives: [{ directive: NgxEchartsDirective, inputs: ['options', 'theme', 'initOpts'] }],
  providers: [provideCharts()],
})
export class ChartHost {}
