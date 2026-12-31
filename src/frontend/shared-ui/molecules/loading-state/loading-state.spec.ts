import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import axe from 'axe-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Skeleton } from '../../atoms/skeleton/skeleton';
import { LoadingState, SLOW_LOADING_MS } from './loading-state';

const MESSAGE = 'Leyendo el esquema: 120 de 450 tablas';

// Anfitrión: la carga como la usaría una página; `shown` la crea y la destruye, `custom` proyecta un skeleton propio.
@Component({
  selector: 'dbm-loading-state-host',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LoadingState, Skeleton],
  template: `
    @if (shown()) {
      @if (custom()) {
        <dbm-loading-state
          [message]="message()"
          [cancelLabel]="cancelLabel()"
          (cancelRequested)="cancels.update((n) => n + 1)"
        >
          <dbm-skeleton class="custom" [lines]="7" />
        </dbm-loading-state>
      } @else {
        <dbm-loading-state
          [message]="message()"
          [cancelLabel]="cancelLabel()"
          (cancelRequested)="cancels.update((n) => n + 1)"
        />
      }
    }
    <button type="button" class="outside">Afuera</button>
  `,
})
class Host {
  readonly shown = signal(true);
  readonly custom = signal(false);
  readonly message = signal(MESSAGE);
  readonly cancelLabel = signal('Cancelar');
  readonly cancels = signal(0);
}

interface Rendered {
  readonly fixture: ComponentFixture<Host>;
  readonly element: HTMLElement;
}

/**
 * Renderiza el anfitrión colgado del documento. Con reloj falso: el redibujo se fuerza con `detectChanges`.
 *
 * @param state - Skeleton propio o por defecto.
 * @returns El fixture y su elemento.
 */
function render(state: { custom?: boolean } = {}): Rendered {
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.custom.set(state.custom ?? false);
  fixture.detectChanges();
  const element = fixture.nativeElement as HTMLElement;
  document.body.append(element);
  return { fixture, element };
}

/**
 * Avanza el reloj falso y redibuja.
 *
 * @param rendered - Lo que devolvió `render`.
 * @param ms - Milisegundos.
 */
function advance({ fixture }: Rendered, ms: number): void {
  vi.advanceTimersByTime(ms);
  fixture.detectChanges();
}

/**
 * El texto de la región de estado.
 *
 * @param element - Raíz.
 * @returns El texto, sin espacios en los bordes.
 */
function status(element: HTMLElement): string | undefined {
  return element.querySelector('[role="status"]')?.textContent.trim();
}

/**
 * El botón cancelar, si está.
 *
 * @param element - Raíz.
 * @returns El `<button>` o `null`.
 */
function cancel(element: HTMLElement): HTMLButtonElement | null {
  return element.querySelector<HTMLButtonElement>('.cancel button');
}

describe('dbm-loading-state (molécula)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('al principio muestra solo el skeleton por defecto, de tres líneas', () => {
    const { element } = render();

    expect(element.querySelectorAll('dbm-skeleton .line')).toHaveLength(3);
    expect(status(element)).toBe('');
    expect(cancel(element)).toBeNull();
  });

  it('el umbral es de 2 s (§27.4)', () => {
    expect(SLOW_LOADING_MS).toBe(2000);
  });

  it('la región aria-live existe vacía desde el principio, para que el texto se anuncie al llegar', () => {
    const { element } = render();
    const region = element.querySelector('[role="status"]');

    expect(region?.getAttribute('aria-live')).toBe('polite');
    expect(region?.textContent.trim()).toBe('');
  });

  it('justo antes de 2 s no muestra el texto; al llegar a 2 s, sí, con el botón cancelar', () => {
    const rendered = render();
    advance(rendered, SLOW_LOADING_MS - 1);

    expect(status(rendered.element)).toBe('');
    expect(cancel(rendered.element)).toBeNull();

    advance(rendered, 1);

    expect(status(rendered.element)).toBe(MESSAGE);
    expect(cancel(rendered.element)?.textContent.trim()).toBe('Cancelar');
  });

  it('el texto cambia en vivo en la misma región', () => {
    const rendered = render();
    advance(rendered, SLOW_LOADING_MS);
    const region = rendered.element.querySelector('[role="status"]');
    rendered.fixture.componentInstance.message.set('Leyendo el esquema: 121 de 450 tablas');
    rendered.fixture.detectChanges();

    expect(rendered.element.querySelector('[role="status"]')).toBe(region);
    expect(status(rendered.element)).toBe('Leyendo el esquema: 121 de 450 tablas');
  });

  it('cancelar emite cancelRequested con el mouse y con el teclado', () => {
    const rendered = render();
    advance(rendered, SLOW_LOADING_MS);
    const button = cancel(rendered.element);
    button?.click();
    // Enter o Espacio sobre un botón nativo llegan como click con detail 0.
    button?.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 }));

    expect(rendered.fixture.componentInstance.cancels()).toBe(2);
  });

  it('un doble clic en cancelar emite una sola vez', () => {
    const rendered = render();
    advance(rendered, SLOW_LOADING_MS);
    const button = cancel(rendered.element);
    for (const detail of [1, 2]) {
      button?.dispatchEvent(new MouseEvent('click', { bubbles: true, detail }));
    }

    expect(rendered.fixture.componentInstance.cancels()).toBe(1);
  });

  it('sin cancelLabel no hay botón cancelar', () => {
    const rendered = render();
    rendered.fixture.componentInstance.cancelLabel.set('');
    advance(rendered, SLOW_LOADING_MS);

    expect(cancel(rendered.element)).toBeNull();
    expect(status(rendered.element)).toBe(MESSAGE);
  });

  it('teclado: cancelar está en el orden de Tab; si desaparece con el foco, el foco queda en la molécula', () => {
    const rendered = render();
    advance(rendered, SLOW_LOADING_MS);
    const button = cancel(rendered.element);
    button?.focus();

    expect(document.activeElement).toBe(button);
    expect(button?.tabIndex).toBe(0);

    rendered.fixture.componentInstance.cancelLabel.set('');
    rendered.fixture.detectChanges();

    expect(document.activeElement).toBe(rendered.element.querySelector('dbm-loading-state .root'));
  });

  it('con un skeleton propio no dibuja el de por defecto', () => {
    const { element } = render({ custom: true });

    expect(element.querySelectorAll('dbm-skeleton')).toHaveLength(1);
    expect(element.querySelectorAll('dbm-skeleton.custom .line')).toHaveLength(7);
  });

  it('el temporizador del plazo se limpia al destruirse', () => {
    // Con el reloj real: espiar el setTimeout falso deja el reloj falso instalado en las pruebas de los otros archivos.
    // Angular también agenda sus propios temporizadores al redibujar: se sigue solo el del plazo, por su demora.
    vi.useRealTimers();
    const setSpy = vi.spyOn(globalThis, 'setTimeout');
    const clearSpy = vi.spyOn(globalThis, 'clearTimeout');
    const rendered = render();
    const index = setSpy.mock.calls.findIndex(([, delay]) => delay === SLOW_LOADING_MS);
    const timer: unknown = setSpy.mock.results[index]?.value;

    rendered.fixture.componentInstance.shown.set(false);
    rendered.fixture.detectChanges();

    expect(index).toBeGreaterThanOrEqual(0);
    expect(rendered.element.querySelector('dbm-loading-state')).toBeNull();
    expect(clearSpy.mock.calls.some(([id]) => id === timer)).toBe(true);
    setSpy.mockRestore();
    clearSpy.mockRestore();
  });

  it('una molécula nueva arranca su propio plazo de 2 s', () => {
    const rendered = render();
    advance(rendered, SLOW_LOADING_MS - 1);
    rendered.fixture.componentInstance.shown.set(false);
    rendered.fixture.detectChanges();
    rendered.fixture.componentInstance.shown.set(true);
    rendered.fixture.detectChanges();
    advance(rendered, 1);

    expect(status(rendered.element)).toBe('');
    advance(rendered, SLOW_LOADING_MS);
    expect(status(rendered.element)).toBe(MESSAGE);
  });

  it('un texto enorme sin espacios se muestra entero y como texto', () => {
    const rendered = render();
    const huge = `<i>${'9'.repeat(50_000)}</i>`;
    rendered.fixture.componentInstance.message.set(huge);
    advance(rendered, SLOW_LOADING_MS);

    expect(status(rendered.element)).toBe(huge);
    expect(rendered.element.querySelector('[role="status"] i')).toBeNull();
  });

  it.each<[string, number]>([
    ['cargando', 0],
    ['carga lenta', SLOW_LOADING_MS],
  ])('sin violaciones de axe-core: %s', async (_name, ms) => {
    const rendered = render();
    advance(rendered, ms);
    vi.useRealTimers();

    const result = await axe.run(rendered.element, { rules: { region: { enabled: false } } });

    expect(result.violations.map((violation) => violation.id)).toEqual([]);
  });
});
