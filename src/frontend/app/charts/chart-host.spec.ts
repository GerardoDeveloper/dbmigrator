// Prueba aislada de ChartHost (010 T001, NC-010.1): reexpone las entradas de ngx-echarts y su carga de ECharts se cancela
// con la vista del elemento, también cuando el gráfico vive dentro de un @if de un componente que sigue vivo.
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { getInstanceByDom } from 'echarts/core';
import { NGX_ECHARTS_CONFIG } from 'ngx-echarts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ChartHost } from './chart-host';
import { CHART_INIT_OPTIONS, type ChartOptions } from './provide-charts';

// jsdom no trae ResizeObserver, que ngx-echarts exige al iniciar: el doble no observa nada.
class NoopResizeObserver {
  observe(): void {
    // Sin cambios de tamaño en jsdom.
  }
  disconnect(): void {
    // Nada que desconectar.
  }
  unobserve(): void {
    // Nada que dejar de observar.
  }
}

const OPTIONS: ChartOptions = {
  xAxis: { type: 'category', data: ['a'] },
  yAxis: {},
  series: [{ type: 'bar', data: [1] }],
};

@Component({
  selector: 'dbm-chart-host-probe',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ChartHost],
  template: `@if (shown()) {
    <div dbmChart data-testid="c" [options]="options" [initOpts]="initOpts"></div>
  }`,
})
class Probe {
  readonly shown = signal(true);
  readonly options = OPTIONS;
  readonly initOpts = CHART_INIT_OPTIONS;
}

/** Valor que gana la carrera si la carga sigue sin cumplirse después de varias vueltas del bucle de eventos. */
async function pending(): Promise<'pending'> {
  await settle();
  return 'pending';
}

/** Deja correr el temporizador de ngx-echarts y la carga diferida de ECharts. */
async function settle(): Promise<void> {
  for (let i = 0; i < 20; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

function chart(root: HTMLElement): HTMLElement {
  const element = root.querySelector<HTMLElement>('[data-testid="c"]');
  if (element === null) {
    throw new Error('no se dibujó el contenedor del gráfico');
  }
  return element;
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', NoopResizeObserver);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('ChartHost', () => {
  it('dibuja el gráfico con las opciones recibidas cuando llega ECharts', async () => {
    const fixture = TestBed.createComponent(Probe);
    fixture.detectChanges();
    await settle();

    const instance = getInstanceByDom(chart(fixture.nativeElement as HTMLElement));
    expect(instance?.getOption()).toHaveProperty('series');
    fixture.destroy();
    expect(instance?.isDisposed()).toBe(true);
  });

  // Determinista: la carga se pide después de cerrar el @if, así no depende de que el módulo ya esté en caché.
  it('cerrar el @if cancela la carga de ECharts de ese elemento, con el componente todavía vivo', async () => {
    const fixture = TestBed.createComponent(Probe);
    fixture.detectChanges();
    const config = fixture.debugElement.query(By.directive(ChartHost)).injector.get(NGX_ECHARTS_CONFIG);
    fixture.componentInstance.shown.set(false);
    fixture.detectChanges();

    const outcome = await Promise.race([(config.echarts as () => Promise<unknown>)().then(() => 'loaded'), pending()]);
    expect(outcome).toBe('pending');
    fixture.destroy();
  });

  it('con el @if abierto la carga entrega el init de ECharts', async () => {
    const fixture = TestBed.createComponent(Probe);
    fixture.detectChanges();
    const config = fixture.debugElement.query(By.directive(ChartHost)).injector.get(NGX_ECHARTS_CONFIG);

    const loaded: unknown = await (config.echarts as () => Promise<unknown>)();
    expect(loaded).toHaveProperty('init', expect.any(Function));
    fixture.destroy();
  });
});
