// Pruebas adversariales de la molécula de carga (010 T005, §27.4 «Cargando», §27.8, §27.9).
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LoadingState, SLOW_LOADING_MS } from './loading-state';

// Anfitrión: la página que muestra la carga y la quita al terminar.
@Component({
  selector: 'dbm-loading-state-adv-host',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LoadingState],
  template: `
    @if (loading()) {
      <dbm-loading-state
        [message]="message()"
        [cancelLabel]="cancelLabel()"
        (cancelRequested)="cancels.update((n) => n + 1)"
      />
    }
  `,
})
class Host {
  readonly loading = signal(true);
  readonly message = signal('');
  readonly cancelLabel = signal('Cancelar');
  readonly cancels = signal(0);
}

/**
 * Renderiza el anfitrión con detección automática (sin zone.js, como la app) y colgado del documento.
 *
 * @returns El fixture y su elemento.
 */
function render(): { fixture: ComponentFixture<Host>; element: HTMLElement } {
  const fixture = TestBed.createComponent(Host);
  fixture.autoDetectChanges();
  fixture.detectChanges();
  const element = fixture.nativeElement as HTMLElement;
  document.body.append(element);
  return { fixture, element };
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

// Margen para que corra el planificador de Angular sin zone.js (setTimeout y requestAnimationFrame, ambos falsos).
const SCHEDULER_MS = 50;

/**
 * Avanza el reloj falso y deja correr el planificador de Angular.
 *
 * @param ms - Milisegundos antes del margen del planificador.
 */
async function advance(ms: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
  await vi.advanceTimersByTimeAsync(SCHEDULER_MS);
}

describe('dbm-loading-state (adversarial)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // Sin zone.js nadie redibuja por un setTimeout: tiene que hacerlo la señal. Se avanza el reloj y se deja correr el
  // planificador de Angular, sin detectChanges manual.
  it('sin zone.js, a los 2 s el texto y el botón aparecen solos, sin detectChanges manual', async () => {
    const { fixture, element } = render();
    fixture.componentInstance.message.set('Leyendo el esquema: 1 de 2 tablas');
    await vi.advanceTimersByTimeAsync(SLOW_LOADING_MS);
    await vi.advanceTimersByTimeAsync(SLOW_LOADING_MS);

    expect(status(element)).toBe('Leyendo el esquema: 1 de 2 tablas');
    expect(element.querySelector('dbm-button')).not.toBeNull();
  });

  it('destruida antes de 2 s: no queda ningún temporizador pendiente ni lanza al vencer el plazo', async () => {
    const { fixture } = render();
    await vi.advanceTimersByTimeAsync(SLOW_LOADING_MS - 1);
    fixture.componentInstance.loading.set(false);
    await vi.advanceTimersByTimeAsync(1);

    expect(vi.getTimerCount()).toBe(0);
    await expect(vi.advanceTimersByTimeAsync(SLOW_LOADING_MS)).resolves.toBeDefined();
  });

  it('mensaje vacío a los 2 s y que llega después: la región ya existe y lo muestra al llegar', async () => {
    const { fixture, element } = render();
    await advance(SLOW_LOADING_MS);
    expect(status(element)).toBe('');

    fixture.componentInstance.message.set('<b>Contando</b> filas: 10 de 20');
    await advance(0);

    expect(status(element)).toBe('<b>Contando</b> filas: 10 de 20');
    expect(element.querySelector('[role="status"] b')).toBeNull();
  });

  it('cancelar justo cuando el botón desaparece: si el texto se vacía antes del clic, no emite', async () => {
    const { fixture, element } = render();
    await advance(SLOW_LOADING_MS);
    const button = element.querySelector<HTMLButtonElement>('dbm-button button');
    expect(button).not.toBeNull();

    fixture.componentInstance.cancelLabel.set('');
    await advance(0);
    button?.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));

    expect(fixture.componentInstance.cancels()).toBe(0);
  });

  it('cancelar con el foco y quitar la carga: el foco queda en <body> si la página no pone su respaldo', async () => {
    // Documenta un límite, no un defecto: el respaldo de la molécula es su propia raíz, que se va con ella.
    const { fixture, element } = render();
    await advance(SLOW_LOADING_MS);
    const button = element.querySelector<HTMLButtonElement>('dbm-button button');
    expect(button).not.toBeNull();
    button?.focus();
    expect(document.activeElement).toBe(button);

    fixture.componentInstance.loading.set(false);
    await advance(0);

    expect(document.activeElement).toBe(document.body);
  });
});
