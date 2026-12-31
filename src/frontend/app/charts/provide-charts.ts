import { DestroyRef, inject, type Provider } from '@angular/core';
import type { BarSeriesOption } from 'echarts/charts';
import type { GridComponentOption } from 'echarts/components';
import type { ComposeOption, EChartsInitOpts } from 'echarts/core';
import { NGX_ECHARTS_CONFIG } from 'ngx-echarts';

/** Opciones de un gráfico con los módulos registrados en echarts-setup.ts. */
export type ChartOptions = ComposeOption<BarSeriesOption | GridComponentOption>;

/** Opciones de arranque de todo gráfico: renderizador SVG, el único registrado. */
export const CHART_INIT_OPTIONS: EChartsInitOpts = { renderer: 'svg' };

/** Módulo diferido de ECharts que recibe `ngx-echarts`: solo usa su `init`. */
type EchartsModule = Pick<typeof import('./echarts-setup'), 'init'>;

/** Configuración de `ngx-echarts` con la carga diferida de ECharts. */
interface ChartsConfig {
  readonly echarts: () => Promise<EchartsModule>;
}

/**
 * Configura `ngx-echarts` (010 NC-010.1) con ECharts cargado en diferido y una carga que se cancela con la vista.
 *
 * Porqué una función que importa: `ngx-echarts` llama a `init` del módulo que devuelve la promesa, así el chunk de
 * ECharts (echarts-setup.ts) se descarga recién cuando la primera vista dibuja un gráfico y no entra en el arranque.
 *
 * Dónde va: en `providers` de la directiva `ChartHost` (chart-host.ts), así la cancelación queda atada a la vista del
 * elemento del gráfico, también dentro de un `@if`.
 *
 * @returns El proveedor para `providers` de una directiva o un componente.
 */
export function provideCharts(): Provider {
  return { provide: NGX_ECHARTS_CONFIG, useFactory: cancellableCharts };
}

/**
 * Configuración cuya carga de ECharts no llega a `ngx-echarts` si la vista del inyector ya se destruyó.
 *
 * Porqué: `ngx-echarts` no cancela la carga en vuelo; al llegar el módulo llamaría a `init` sobre un nodo suelto (una
 * instancia de ECharts que nadie libera) y emitiría `chartInit` sobre una directiva destruida (advertencia NG0953). Con
 * la vista destruida, la carga devuelve una promesa nueva que nunca se cumple: nadie la retiene y la recolecta el GC con
 * la directiva. Es nueva en cada carga para no acumular reacciones en una promesa compartida.
 *
 * @returns La configuración; corre en un contexto de inyección.
 */
function cancellableCharts(): ChartsConfig {
  let alive = true;
  inject(DestroyRef).onDestroy(() => {
    alive = false;
  });
  /**
   * Carga el chunk de ECharts (`echarts-setup.ts`) y entrega solo su `init` si la vista sigue viva.
   *
   * Contrato: la promesa se cumple con `init` mientras la vista existe. Si la vista se destruye durante la carga, la
   * promesa queda sin cumplirse a propósito (ver `cancellableCharts`).
   *
   * @returns El módulo con `init`, o una promesa que nunca se cumple si la vista ya se destruyó.
   */
  const load = async (): Promise<EchartsModule> => {
    const { init } = await import('./echarts-setup');
    return alive ? { init } : new Promise<never>(() => undefined);
  };
  return { echarts: load };
}
