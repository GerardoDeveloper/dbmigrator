import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';

import { Button } from '../../atoms/button/button';
import { EmptyState } from './empty-state';

const MESSAGE = 'Todavía no tenés conexiones. Creá la primera para empezar.';

// Anfitrión: el estado vacío como lo usaría una página, con ilustración y acción opcionales.
@Component({
  selector: 'dbm-empty-state-host',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, EmptyState],
  template: `
    <dbm-empty-state [message]="message()">
      @if (withIllustration()) {
        <svg dbmEmptyIllustration viewBox="0 0 10 10"><circle cx="5" cy="5" r="4" /></svg>
      }
      @if (withAction()) {
        <dbm-button dbmEmptyAction variant="primary" (pressed)="presses.update((n) => n + 1)"
          >Nueva conexión</dbm-button
        >
      }
    </dbm-empty-state>
  `,
})
class Host {
  readonly message = signal(MESSAGE);
  readonly withIllustration = signal(true);
  readonly withAction = signal(true);
  readonly presses = signal(0);
}

/**
 * Renderiza el anfitrión colgado del documento.
 *
 * @param state - Partes opcionales.
 * @returns El fixture y su elemento.
 */
async function render(
  state: { illustration?: boolean; action?: boolean } = {},
): Promise<{ fixture: ComponentFixture<Host>; element: HTMLElement }> {
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.withIllustration.set(state.illustration ?? true);
  fixture.componentInstance.withAction.set(state.action ?? true);
  await fixture.whenStable();
  const element = fixture.nativeElement as HTMLElement;
  document.body.append(element);
  return { fixture, element };
}

describe('dbm-empty-state (molécula)', () => {
  it('muestra la explicación, la ilustración y la acción, en ese orden', async () => {
    const { element } = await render();
    const parts = [...element.querySelectorAll('dbm-empty-state > *')].map((part) => part.className);

    expect(element.querySelector('.message')?.textContent).toBe(MESSAGE);
    expect(parts).toEqual(['illustration', 'message', 'action']);
    expect(element.querySelector('.illustration svg')).not.toBeNull();
    expect(element.querySelector('.action button')?.textContent.trim()).toBe('Nueva conexión');
  });

  it('la ilustración es decorativa: queda fuera del árbol de accesibilidad', async () => {
    const { element } = await render();

    expect(element.querySelector('.illustration')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('la acción emite su salida con el mouse', async () => {
    const { fixture, element } = await render();

    element.querySelector('button')?.click();

    expect(fixture.componentInstance.presses()).toBe(1);
  });

  it('teclado: la acción es el único elemento del orden de Tab y recibe el foco', async () => {
    const { element } = await render();
    const focusable = element.querySelectorAll('button, a[href], [tabindex]:not([tabindex="-1"])');
    const button = element.querySelector('button');
    button?.focus();

    expect(focusable).toHaveLength(1);
    expect(document.activeElement).toBe(button);
  });

  it('sin ilustración ni acción, esas ranuras quedan vacías (display: none) y queda la explicación', async () => {
    const { element } = await render({ illustration: false, action: false });

    expect(element.querySelector('.illustration')?.matches(':empty')).toBe(true);
    expect(element.querySelector('.action')?.matches(':empty')).toBe(true);
    expect(element.querySelector('.message')?.textContent).toBe(MESSAGE);
  });

  it('la explicación cambia en vivo cuando cambia la entrada', async () => {
    const { fixture, element } = await render();
    fixture.componentInstance.message.set('No hay planes guardados.');
    await fixture.whenStable();

    expect(element.querySelector('.message')?.textContent).toBe('No hay planes guardados.');
  });

  it('un texto enorme sin espacios se dibuja entero, como texto y no como marcado', async () => {
    const { fixture, element } = await render();
    const huge = `<b>${'x'.repeat(50_000)}</b>`;
    fixture.componentInstance.message.set(huge);
    await fixture.whenStable();

    expect(element.querySelector('.message')?.textContent).toBe(huge);
    expect(element.querySelector('.message b')).toBeNull();
  });

  it.each<[string, { illustration: boolean; action: boolean }]>([
    ['completo', { illustration: true, action: true }],
    ['solo explicación', { illustration: false, action: false }],
  ])('sin violaciones de axe-core: %s', async (_name, state) => {
    const { element } = await render(state);

    const result = await axe.run(element, { rules: { region: { enabled: false } } });

    expect(result.violations.map((violation) => violation.id)).toEqual([]);
  });
});
