import { DestroyRef, inject, InjectionToken, type Provider } from '@angular/core';
import type { BarSeriesOption } from 'echarts/charts';
import type { GridComponentOption } from 'echarts/components';
import type { ComposeOption, EChartsInitOpts } from 'echarts/core';
import { NGX_ECHARTS_CONFIG } from 'ngx-echarts';

/** Opciones de un gráfico con los módulos registrados en echarts-setup.ts. */
export type ChartOptions = ComposeOption<BarSeriesOption | GridComponentOption>;

/** Opciones de arranque de todo gráfico: renderizador SVG, el único registrado. */
export const CHART_INIT_OPTIONS: EChartsInitOpts = { renderer: 'svg' };

/** Módulo diferido de ECharts que recibe `ngx-echarts`: solo usa su `init`. */
export type EchartsModule = Pick<typeof import('./echarts-setup'), 'init'>;

/**
 * Carga del chunk de ECharts (`echarts-setup.ts`); por defecto, el `import()` diferido.
 *
 * Porqué: es el punto por donde entra el chunk de ECharts. Se puede sustituir por otra carga en una vista o en pruebas.
 */
export const ECHARTS_LOADER = new InjectionToken<() => Promise<EchartsModule>>('ECHARTS_LOADER', {
  providedIn: 'root',
  /**
   * Entrega el cargador por defecto: el `import()` diferido de `echarts-setup.ts`.
   *
   * Porqué un `factory` y no un valor fijo: con `providedIn: 'root'` el token resuelve sin configuración, y una vista o
   * una prueba puede proveer otro cargador para sustituir el chunk de ECharts sin tocar este archivo.
   *
   * @returns La función `importEchartsSetup`, la misma en cada llamada. No lanza.
   */
  factory: () => importEchartsSetup,
});

/**
 * Importa el chunk diferido de ECharts y entrega solo su `init`.
 *
 * @returns El módulo con `init`.
 */
async function importEchartsSetup(): Promise<EchartsModule> {
  const { init } = await import('./echarts-setup');
  return { init };
}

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
 * Configuración cuya carga de ECharts solo llega a `ngx-echarts` si es la última pedida y la vista sigue viva.
 *
 * Porqué: `ngx-echarts` no cancela la carga en vuelo. Si la vista se destruye, al llegar el módulo llamaría a `init`
 * sobre un nodo suelto (una instancia que nadie libera) y emitiría `chartInit` sobre una directiva destruida (NG0953).
 * Si pide otra carga antes de que llegue la primera (cambio de tema u opciones mientras carga), las dos llamarían a
 * `init` sobre el mismo nodo: ECharts devuelve la instancia ya creada y `chartInit` sale dos veces con ella, con el tema
 * de la que llegó primero. Una carga descartada devuelve una promesa nueva que nunca se cumple: nadie la retiene y la
 * recolecta el GC; es nueva en cada carga para no acumular reacciones en una promesa compartida.
 *
 * @returns La configuración; corre en un contexto de inyección.
 */
function cancellableCharts(): ChartsConfig {
  const importEcharts = inject(ECHARTS_LOADER);
  let alive = true;
  let latest = 0;
  inject(DestroyRef).onDestroy(() => {
    alive = false;
  });
  /**
   * Carga el chunk de ECharts y entrega su `init` si es la última carga pedida y la vista sigue viva.
   *
   * Contrato: la promesa se cumple con `init` solo para la carga más reciente mientras la vista existe; las anteriores
   * y las que llegan con la vista destruida quedan sin cumplirse a propósito (ver `cancellableCharts`).
   *
   * @returns El módulo con `init`, o una promesa que nunca se cumple si la carga quedó descartada.
   */
  const load = async (): Promise<EchartsModule> => {
    latest += 1;
    const ticket = latest;
    const echarts = await importEcharts();
    return alive && ticket === latest ? echarts : new Promise<never>(() => undefined);
  };
  return { echarts: load };
}
