import { TestBed } from '@angular/core/testing';
import { NGX_ECHARTS_CONFIG } from 'ngx-echarts';
import { describe, expect, it } from 'vitest';

import { init } from './echarts-setup';
import { CHART_INIT_OPTIONS, ECHARTS_LOADER, type EchartsModule, provideCharts } from './provide-charts';

describe('provideCharts', () => {
  it('configura ngx-echarts con ECharts en diferido: entrega una función que importa el módulo, no el módulo', async () => {
    TestBed.configureTestingModule({ providers: [provideCharts()] });
    const config = TestBed.inject(NGX_ECHARTS_CONFIG);

    expect(typeof config.echarts).toBe('function');
    const loaded: unknown = await (config.echarts as () => Promise<unknown>)();
    expect(loaded).toHaveProperty('init', expect.any(Function));
  });

  it('con dos cargas en vuelo solo se cumple la última pedida, aunque la primera llegue antes', async () => {
    const resolvers: ((module: EchartsModule) => void)[] = [];
    const loader = (): Promise<EchartsModule> => new Promise((resolve) => resolvers.push(resolve));
    TestBed.configureTestingModule({ providers: [provideCharts(), { provide: ECHARTS_LOADER, useValue: loader }] });
    const load = TestBed.inject(NGX_ECHARTS_CONFIG).echarts as () => Promise<EchartsModule>;
    const settled: string[] = [];
    void load().then(() => settled.push('primera'));
    void load().then(() => settled.push('segunda'));

    resolvers[0]?.({ init });
    resolvers[1]?.({ init });
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(settled).toEqual(['segunda']);
  });

  it('dibuja con el renderizador SVG, el único registrado', () => {
    expect(CHART_INIT_OPTIONS).toEqual({ renderer: 'svg' });
  });
});
