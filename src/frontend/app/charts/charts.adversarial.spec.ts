// Pruebas adversariales de los gráficos (010 T001, NC-010.1): destruir la vista antes de que llegue ECharts, cambiar el
// esquema mientras carga, un contenedor de tamaño 0, una ventana sin matchMedia y los oyentes de la consulta de medios.
import { DOCUMENT, Injector, runInInjectionContext } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { getInstanceByDom } from 'echarts/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ChartDemo } from '../../gallery/chart-demo';
import { chartTheme } from './chart-theme';
import { preferredColorScheme } from './color-scheme';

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

let query: CountingQuery;

beforeEach(() => {
  query = new CountingQuery();
  vi.stubGlobal('ResizeObserver', NoopResizeObserver);
  vi.stubGlobal('matchMedia', () => query);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** Espera a que corran los temporizadores y la carga diferida de ECharts (sin reloj falso: la carga es un import()). */
async function settle(): Promise<void> {
  for (let i = 0; i < 20; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

function chartElement(root: HTMLElement): HTMLElement {
  const element = root.querySelector<HTMLElement>('[data-testid="gallery-chart"]');
  if (element === null) {
    throw new Error('no se dibujó el contenedor del gráfico');
  }
  return element;
}

describe('gráficos (adversarial)', () => {
  it('destruir la vista mientras ECharts carga no deja una instancia viva ni avisa por consola', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const fixture = TestBed.createComponent(ChartDemo);
    fixture.detectChanges();
    const element = chartElement(fixture.nativeElement as HTMLElement);
    // Corre el setTimeout de ngAfterViewInit de ngx-echarts, que pide el módulo; la vista se destruye antes de que llegue.
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.destroy();
    await settle();

    // isDisposed() vale true solo si alguien llamó a dispose(); una instancia viva sobre un nodo suelto es una fuga.
    const leaked = getInstanceByDom(element);
    expect(leaked === undefined ? true : leaked.isDisposed()).toBe(true);
    // NG0953: ngx-echarts emite chartInit sobre la directiva ya destruida.
    expect(warn.mock.calls.flat().filter((m) => String(m).includes('NG0953'))).toEqual([]);
  });

  it('cambiar el esquema mientras ECharts carga deja el gráfico con el tema nuevo y una sola instancia', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const fixture = TestBed.createComponent(ChartDemo);
    fixture.detectChanges();
    const element = chartElement(fixture.nativeElement as HTMLElement);
    await new Promise((resolve) => setTimeout(resolve, 0));
    query.change(true);
    fixture.detectChanges();
    await settle();

    const option = getInstanceByDom(element)?.getOption() as { color?: unknown } | undefined;
    expect(option?.color).toEqual(chartTheme('dark')['color']);
    // ECharts avisa si se inicia dos veces sobre el mismo nodo (dos cargas en vuelo).
    expect(warn.mock.calls.flat().filter((m) => String(m).includes('already initialized'))).toEqual([]);
    fixture.destroy();
  });

  it('destruir y volver a crear la vista 50 veces no acumula oyentes de matchMedia', async () => {
    for (let i = 0; i < 50; i += 1) {
      const fixture = TestBed.createComponent(ChartDemo);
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
