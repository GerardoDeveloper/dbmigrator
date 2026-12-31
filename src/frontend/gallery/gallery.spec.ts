// Galería de componentes (010 T016): se dibuja con cada sección, las salidas de los componentes llegan a la región de
// estado y el recorrido de estados no pierde el foco. El recorrido en Chromium, con axe-core en claro y oscuro y a 200 %,
// está en tests/e2e/gallery.spec.ts.
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import axe from 'axe-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SLOW_LOADING_MS } from '../shared-ui/molecules/loading-state/loading-state';
import { Gallery } from './gallery';
import { GALLERY_TEXT } from './gallery-text';

interface Rendered {
  readonly fixture: ComponentFixture<Gallery>;
  readonly element: HTMLElement;
}

/**
 * Dibuja la galería colgada del documento.
 *
 * @returns El fixture y su elemento.
 */
function render(): Rendered {
  const fixture = TestBed.createComponent(Gallery);
  fixture.detectChanges();
  const element = fixture.nativeElement as HTMLElement;
  document.body.append(element);
  return { fixture, element };
}

/**
 * Busca un botón por su texto dentro de un contenedor.
 *
 * @param root - Contenedor.
 * @param text - Texto visible del botón.
 * @returns El botón.
 * @throws {Error} Si no está.
 */
function button(root: Element, text: string): HTMLButtonElement {
  const found = [...root.querySelectorAll('button')].find((candidate) => candidate.textContent.trim() === text);
  if (found === undefined) {
    throw new Error(`falta el botón ${text}`);
  }
  return found;
}

/**
 * Busca un elemento que tiene que existir.
 *
 * @param root - Contenedor.
 * @param selector - Selector CSS.
 * @returns El elemento.
 */
function find(root: Element, selector: string): HTMLElement {
  const found = root.querySelector<HTMLElement>(selector);
  if (found === null) {
    throw new Error(`falta ${selector}`);
  }
  return found;
}

// jsdom no trae ResizeObserver, que el navegador sí tiene y ngx-echarts exige al iniciar el gráfico de la galería
// (chart-demo.ts). El doble no observa nada: que el gráfico se dibuje y se adapte lo prueba tests/e2e/gallery-chart.spec.ts
// en Chromium.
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

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', NoopResizeObserver);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('galería de componentes', () => {
  it('tiene una sección por componente de shared-ui, con su entrada en la navegación', () => {
    const { element } = render();
    const sections = [...element.querySelectorAll('section')].map((section) => section.id);
    const links = [...element.querySelectorAll('nav a')].map((link) => link.getAttribute('href'));

    expect(sections).toEqual([
      'gallery-button',
      'gallery-icon',
      'gallery-skeleton',
      'gallery-focus-fallback',
      'gallery-problem-message',
      'gallery-empty-state',
      'gallery-loading-state',
      'gallery-error-state',
      'gallery-tabs',
      'gallery-chart',
      'gallery-app-shell',
    ]);
    expect(links).toEqual(sections.map((id) => `#${id}`));
  });

  it('las salidas de error y carga escriben su aviso en la región de estado', () => {
    vi.useFakeTimers();
    const { fixture, element } = render();
    const status = find(element, '[data-testid="gallery-status"]');
    const error = find(element, '#gallery-error-state');

    button(error, GALLERY_TEXT.error.copy).click();
    fixture.detectChanges();
    expect(status.textContent).toBe(GALLERY_TEXT.error.copied);

    button(error, GALLERY_TEXT.error.retry).click();
    fixture.detectChanges();
    expect(status.textContent).toBe(GALLERY_TEXT.error.retried);

    vi.advanceTimersByTime(SLOW_LOADING_MS);
    fixture.detectChanges();
    button(find(element, '#gallery-loading-state'), GALLERY_TEXT.loading.cancel).click();
    fixture.detectChanges();
    expect(status.textContent).toBe(GALLERY_TEXT.loading.cancelled);
  });

  it('recorrido: error → carga → vacío → carga, con el foco en el recuadro cada vez que se quita la parte', () => {
    vi.useFakeTimers();
    const { fixture, element } = render();
    const stage = find(element, '[data-testid="flow-stage"]');

    const retry = button(stage, GALLERY_TEXT.error.retry);
    retry.focus();
    retry.click();
    fixture.detectChanges();
    expect(stage.querySelector('dbm-loading-state')).not.toBeNull();
    expect(document.activeElement).toBe(stage);

    vi.advanceTimersByTime(SLOW_LOADING_MS);
    fixture.detectChanges();
    const cancel = button(stage, GALLERY_TEXT.loading.cancel);
    cancel.focus();
    cancel.click();
    fixture.detectChanges();
    expect(stage.querySelector('dbm-empty-state')).not.toBeNull();
    expect(document.activeElement).toBe(stage);

    const reload = button(stage, GALLERY_TEXT.empty.reload);
    reload.focus();
    reload.click();
    fixture.detectChanges();
    expect(stage.querySelector('dbm-loading-state')).not.toBeNull();
    expect(document.activeElement).toBe(stage);
  });

  it('sin violaciones de axe-core', async () => {
    const { element } = render();

    const result = await axe.run(element);

    expect(result.violations.map((violation) => violation.id)).toEqual([]);
  });
});
