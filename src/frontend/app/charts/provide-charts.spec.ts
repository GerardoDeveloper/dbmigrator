import { TestBed } from '@angular/core/testing';
import { NGX_ECHARTS_CONFIG } from 'ngx-echarts';
import { describe, expect, it } from 'vitest';

import { CHART_INIT_OPTIONS, provideCharts } from './provide-charts';

describe('provideCharts', () => {
  it('configura ngx-echarts con ECharts en diferido: entrega una función que importa el módulo, no el módulo', async () => {
    TestBed.configureTestingModule({ providers: [provideCharts()] });
    const config = TestBed.inject(NGX_ECHARTS_CONFIG);

    expect(typeof config.echarts).toBe('function');
    const loaded: unknown = await (config.echarts as () => Promise<unknown>)();
    expect(loaded).toHaveProperty('init', expect.any(Function));
  });

  it('dibuja con el renderizador SVG, el único registrado', () => {
    expect(CHART_INIT_OPTIONS).toEqual({ renderer: 'svg' });
  });
});
