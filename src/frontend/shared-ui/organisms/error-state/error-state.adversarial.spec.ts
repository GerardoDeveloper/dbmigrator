// Pruebas adversariales del organismo de error (010 T005, §27.4 «Error», §27.8).
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import type { ProblemText } from '../../molecules/problem-message/problem-message';
import { ErrorState, type ErrorDetail } from './error-state';

const TEXT: ProblemText = {
  title: 'No se pudo leer el esquema',
  whatLabel: 'Qué pasó',
  what: 'La conexión se cortó.',
  whyLabel: 'Por qué puede ser',
  why: 'La red se cayó.',
  actionLabel: 'Qué hacer',
  action: 'Reintentá.',
};

/**
 * Arma un detalle con el texto dado.
 *
 * @param text - Texto del detalle.
 * @returns El detalle.
 */
function detailOf(text: string): ErrorDetail {
  return { label: 'Ver detalle técnico', copyLabel: 'Copiar detalle', text };
}

@Component({
  selector: 'dbm-error-state-adv-host',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ErrorState],
  template: `
    <dbm-error-state
      [text]="text()"
      retryLabel="Reintentar"
      [detail]="detail()"
      (retry)="retries.update((n) => n + 1)"
      (copyDetail)="copies.update((list) => [...list, $event])"
    />
  `,
})
class Host {
  readonly text = signal(TEXT);
  readonly detail = signal<ErrorDetail | undefined>(detailOf('ECONNRESET'));
  readonly retries = signal(0);
  readonly copies = signal<readonly string[]>([]);
}

/**
 * Renderiza el anfitrión colgado del documento.
 *
 * @returns El fixture y su raíz.
 */
async function render(): Promise<{ fixture: ComponentFixture<Host>; element: HTMLElement }> {
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const element = fixture.nativeElement as HTMLElement;
  document.body.append(element);
  return { fixture, element };
}

/**
 * Los botones del organismo: Reintentar y, si hay detalle, Copiar.
 *
 * @param element - Raíz.
 * @returns Los `<button>` en orden de documento.
 */
function buttons(element: HTMLElement): HTMLButtonElement[] {
  return [...element.querySelectorAll<HTMLButtonElement>('dbm-button button')];
}

describe('dbm-error-state (adversarial)', () => {
  it('el detalle cambia con el <details> abierto: Copiar emite el texto nuevo, no el viejo', async () => {
    const { fixture, element } = await render();
    const details = element.querySelector('details');
    if (details === null) {
      throw new Error('sin <details>');
    }
    details.open = true;
    fixture.componentInstance.detail.set(detailOf('ETIMEDOUT nuevo'));
    await fixture.whenStable();

    buttons(element)[1]?.click();

    expect(element.querySelector('pre')?.textContent).toBe('ETIMEDOUT nuevo');
    expect(fixture.componentInstance.copies()).toEqual(['ETIMEDOUT nuevo']);
  });

  it('el detalle desaparece abierto con el foco en Copiar: el foco queda en el organismo', async () => {
    const { fixture, element } = await render();
    const details = element.querySelector('details');
    if (details !== null) {
      details.open = true;
    }
    buttons(element)[1]?.focus();

    fixture.componentInstance.detail.set(undefined);
    await fixture.whenStable();

    expect(document.activeElement).toBe(element.querySelector('.root'));
  });

  it('texto enorme con HTML, RTL, NUL, BOM y combinantes se muestra como texto y se copia sin tocar', async () => {
    const hostile = `<img src=x onerror=alert(1)>\u202Eשלום\u0000\uFEFFe\u0301🧨`.repeat(5000);
    const { fixture, element } = await render();
    fixture.componentInstance.detail.set(detailOf(hostile));
    await fixture.whenStable();

    buttons(element)[1]?.click();

    expect(element.querySelector('pre img')).toBeNull();
    expect(element.querySelector('pre')?.textContent).toBe(hostile);
    expect(fixture.componentInstance.copies()).toEqual([hostile]);
  });

  it('Reintentar repetido con el teclado (detail 0) emite cada vez: no se pierde ningún pedido', async () => {
    const { fixture, element } = await render();
    const retry = buttons(element)[0];
    for (let index = 0; index < 5; index += 1) {
      retry?.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 }));
    }

    expect(fixture.componentInstance.retries()).toBe(5);
  });

  // El contrato del organismo: «con un texto en blanco, esa parte no aparece». Un espacio de ancho cero, un NUL o un
  // separador de palabras no se ven, pero String.prototype.trim() no los quita: aparece un «Ver detalle técnico» vacío.
  it.each([
    ['espacio de ancho cero', '\u200B'],
    ['NUL', '\u0000'],
    ['unión de palabras', '\u2060'],
  ])('un detalle que solo tiene %s cuenta como en blanco y no aparece', async (_name, text) => {
    const { fixture, element } = await render();
    fixture.componentInstance.detail.set(detailOf(text));
    await fixture.whenStable();

    expect(element.querySelector('details')).toBeNull();
  });

  it('control: un detalle con BOM y espacios no aparece (trim sí los quita)', async () => {
    const { fixture, element } = await render();
    fixture.componentInstance.detail.set(detailOf('\uFEFF \n\t\u00A0'));
    await fixture.whenStable();

    expect(element.querySelector('details')).toBeNull();
  });
});
