// Pruebas adversariales de los gráficos (010 T001, NC-010.1): destruir la vista antes de que llegue ECharts, cambiar el
// esquema mientras carga, un contenedor de tamaño 0, una ventana sin matchMedia y los oyentes de la consulta de medios.
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DOCUMENT,
  Injector,
  OutputEmitterRef,
  runInInjectionContext,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { type ECharts, getInstanceByDom } from 'echarts/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ChartHost } from './chart-host';
import { chartTheme } from './chart-theme';
import { preferredColorScheme } from './color-scheme';
import { init } from './echarts-setup';
import { CHART_INIT_OPTIONS, type ChartOptions, ECHARTS_LOADER, type EchartsModule } from './provide-charts';

// jsdom no trae ResizeObserver, que ngx-echarts exige al iniciar: el doble no observa nada.
class NoopResizeObserver {
  observe(): void {
    // Sin cambios de tamaño en jsdom.
  }
  unobserve(): void {
    // Nada que dejar de observar.
  }
  disconnect(): void {
    // Nada que desconectar.
  }
}

/** Consulta de medios falsa que cuenta oyentes vivos, para ver fugas al crear y destruir vistas. */
class CountingQuery {
  matches = false;
  readonly listeners = new Set<(event: MediaQueryListEvent) => void>();
  addEventListener(_type: string, listener: (event: MediaQueryListEvent) => void): void {
    this.listeners.add(listener);
  }
  removeEventListener(_type: string, listener: (event: MediaQueryListEvent) => void): void {
    this.listeners.delete(listener);
  }
  change(matches: boolean): void {
    this.matches = matches;
    for (const listener of this.listeners) {
      listener({ matches } as MediaQueryListEvent);
    }
  }
}

const OPTIONS: ChartOptions = {
  xAxis: { type: 'category', data: ['a', 'b'] },
  yAxis: { type: 'value' },
  series: [{ type: 'bar', data: [1, 2] }],
};

// Anfitrión propio, armado como lo haría una pantalla: la directiva dbmChart con el tema que sigue al esquema del sistema.
@Component({
  selector: 'dbm-chart-adversarial-host',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ChartHost],
  template: `<div dbmChart data-testid="chart" [options]="options" [theme]="theme()" [initOpts]="initOpts"></div>`,
})
class ThemedChart {
  readonly options = OPTIONS;
  readonly initOpts = CHART_INIT_OPTIONS;
  private readonly scheme = preferredColorScheme();
  readonly theme = computed(() => chartTheme(this.scheme()));
}

let query: CountingQuery;

beforeEach(() => {
  query = new CountingQuery();
  vi.stubGlobal('ResizeObserver', NoopResizeObserver);
  vi.stubGlobal('matchMedia', () => query);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Espera a que corran los temporizadores y la carga diferida de ECharts (sin reloj falso: la carga es un import()). */
async function settle(): Promise<void> {
  for (let i = 0; i < 20; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

function chartElement(root: HTMLElement): HTMLElement {
  const element = root.querySelector<HTMLElement>('[data-testid="chart"]');
  if (element === null) {
    throw new Error('no se dibujó el contenedor del gráfico');
  }
  return element;
}

/** Carga de ECharts que el test controla: cada pedido queda en vuelo hasta que el test lo resuelve. */
class GatedLoader {
  private readonly pending: ((module: EchartsModule) => void)[] = [];
  get requests(): number {
    return this.pending.length;
  }
  readonly load = (): Promise<EchartsModule> =>
    new Promise<EchartsModule>((resolve) => {
      this.pending.push(resolve);
    });
  resolve(index: number): void {
    this.pending[index]?.({ init });
  }
}

describe('gráficos (adversarial)', () => {
  // Dos cargas en vuelo de verdad: la del arranque (tema claro) sigue pendiente cuando el cambio de esquema pide la
  // segunda (tema oscuro). Se prueba que lleguen en orden y al revés: en los dos casos gana la última pedida.
  it.each([
    { order: 'en orden', sequence: [0, 1] },
    { order: 'al revés', sequence: [1, 0] },
  ])('dos cargas de ECharts en vuelo que llegan $order dejan una sola instancia, con el tema nuevo', async ({ sequence }) => {
    const loader = new GatedLoader();
    TestBed.configureTestingModule({ providers: [{ provide: ECHARTS_LOADER, useValue: loader.load }] });
    const emit = vi.spyOn(OutputEmitterRef.prototype, 'emit');
    const fixture = TestBed.createComponent(ThemedChart);
    fixture.detectChanges();
    const element = chartElement(fixture.nativeElement as HTMLElement);
    await new Promise((resolve) => setTimeout(resolve, 0));
    query.change(true);
    fixture.detectChanges();
    await settle();
    expect(loader.requests).toBe(2);

    for (const index of sequence) {
      loader.resolve(index);
      await settle();
    }

    const option = getInstanceByDom(element)?.getOption() as { color?: unknown } | undefined;
    expect(option?.color).toEqual(chartTheme('dark')['color']);
    // Una sola llamada a init sobre el nodo: chartInit se emite una vez y con la instancia que vive en el elemento.
    expect(emit.mock.calls).toHaveLength(1);
    expect(emit.mock.calls[0]?.[0]).toBe(getInstanceByDom(element));
    fixture.destroy();
  });

  it('destruir la vista mientras ECharts carga no deja una instancia viva ni emite sobre la directiva destruida', async () => {
    const emit = vi.spyOn(OutputEmitterRef.prototype, 'emit');
    const fixture = TestBed.createComponent(ThemedChart);
    fixture.detectChanges();
    const element = chartElement(fixture.nativeElement as HTMLElement);
    // Corre el setTimeout de ngAfterViewInit de ngx-echarts, que pide el módulo; la vista se destruye antes de que llegue.
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.destroy();
    const emitsBeforeDestroy = emit.mock.calls.length;
    await settle();

    // isDisposed() vale true solo si alguien llamó a dispose(); una instancia viva sobre un nodo suelto es una fuga.
    const leaked = getInstanceByDom(element);
    expect(leaked === undefined ? true : leaked.isDisposed()).toBe(true);
    // NG0953 (la advertencia de Angular por emitir sobre un output destruido) sale de OutputEmitterRef.emit: tras destruir
    // la vista no queda ningún output vivo, así que toda emisión posterior es la de chartInit sobre la directiva muerta.
    expect(emit.mock.calls.length - emitsBeforeDestroy).toBe(0);
  });

  it('cambiar el esquema mientras ECharts carga deja el gráfico con el tema nuevo y una sola instancia', async () => {
    // ngx-echarts emite chartInit con la instancia que devuelve cada init de ECharts. Cuando init encuentra una instancia
    // viva sobre el nodo (la advertencia «already initialized», dos cargas en vuelo) devuelve esa misma: la misma
    // instancia emitida dos veces. Un dispose y un init nuevo (cambio de tema legítimo) emite instancias distintas.
    const emit = vi.spyOn(OutputEmitterRef.prototype, 'emit');
    const fixture = TestBed.createComponent(ThemedChart);
    fixture.detectChanges();
    const element = chartElement(fixture.nativeElement as HTMLElement);
    await new Promise((resolve) => setTimeout(resolve, 0));
    query.change(true);
    fixture.detectChanges();
    await settle();

    const option = getInstanceByDom(element)?.getOption() as { color?: unknown } | undefined;
    expect(option?.color).toEqual(chartTheme('dark')['color']);
    // ECharts avisa si se inicia dos veces sobre el mismo nodo (dos cargas en vuelo): ninguna instancia se repite y solo
    // la última sigue viva. Sin errores de opciones, chartInit es la única emisión de OutputEmitterRef en esta vista.
    const instances = emit.mock.calls.map(([instance]) => instance as ECharts);
    expect(instances.length).toBeGreaterThan(0);
    expect(new Set(instances).size).toBe(instances.length);
    expect(instances.slice(0, -1).every((instance) => instance.isDisposed())).toBe(true);
    // isDisposed() de una instancia viva vale undefined en ECharts 6, no false: por eso «no true».
    expect(instances.at(-1)?.isDisposed()).not.toBe(true);
    expect(instances.at(-1)).toBe(getInstanceByDom(element));
    fixture.destroy();
  });

  it('destruir y volver a crear la vista 50 veces no acumula oyentes de matchMedia', async () => {
    for (let i = 0; i < 50; i += 1) {
      const fixture = TestBed.createComponent(ThemedChart);
      fixture.detectChanges();
      fixture.destroy();
    }
    await settle();

    expect(query.listeners.size).toBe(0);
  });

  // Contrato de preferredColorScheme: «Sin matchMedia (fuera del navegador) vale light».
  it('una ventana sin matchMedia vale claro y no lanza', () => {
    const injector = Injector.create({
      providers: [{ provide: DOCUMENT, useValue: { defaultView: {} } }],
      parent: TestBed.inject(Injector),
    });

    expect(runInInjectionContext(injector, preferredColorScheme)()).toBe('light');
  });
});
