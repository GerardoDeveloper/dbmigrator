import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';

import { Button, type ButtonVariant } from './button';

// Anfitrión de prueba: el átomo se usa como lo usaría una página, con el texto por ng-content.
@Component({
  selector: 'dbm-button-host',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button],
  template: `
    <dbm-button [variant]="variant()" [disabled]="disabled()" (pressed)="presses.update((n) => n + 1)">
      Probar conexión
    </dbm-button>
  `,
})
class ButtonHost {
  readonly variant = signal<ButtonVariant>('secondary');
  readonly disabled = signal(false);
  readonly presses = signal(0);
}

interface Rendered {
  readonly fixture: ComponentFixture<ButtonHost>;
  readonly button: HTMLButtonElement;
}

/**
 * Renderiza el anfitrión con el estado pedido.
 *
 * @param state - Variante y deshabilitado.
 * @returns El fixture y el `<button>` nativo.
 */
async function render(state: { variant?: ButtonVariant; disabled?: boolean } = {}): Promise<Rendered> {
  const fixture = TestBed.createComponent(ButtonHost);
  fixture.componentInstance.variant.set(state.variant ?? 'secondary');
  fixture.componentInstance.disabled.set(state.disabled ?? false);
  await fixture.whenStable();
  const button = (fixture.nativeElement as HTMLElement).querySelector('button');
  if (button === null) {
    throw new Error('dbm-button no dibujó su <button>');
  }
  return { fixture, button };
}

describe('dbm-button (átomo)', () => {
  it('muestra el texto proyectado como nombre accesible del botón', async () => {
    const { button } = await render();

    expect(button.textContent.trim()).toBe('Probar conexión');
  });

  it('nunca es de tipo submit: Enter en un formulario no lo dispara', async () => {
    const { button } = await render({ variant: 'primary' });

    expect(button.type).toBe('button');
  });

  it.each<[ButtonVariant, string]>([
    ['primary', 'mat-mdc-unelevated-button'],
    ['secondary', 'mat-mdc-outlined-button'],
  ])('la variante %s usa la apariencia de Material %s', async (variant, cssClass) => {
    const { button } = await render({ variant });

    expect(button.classList.contains(cssClass)).toBe(true);
  });

  it('sin variante es secundario', async () => {
    const fixture = TestBed.createComponent(Button);
    await fixture.whenStable();
    const button = (fixture.nativeElement as HTMLElement).querySelector('button');

    expect(button?.classList.contains('mat-mdc-outlined-button')).toBe(true);
  });

  it('al activarse emite pressed una vez por activación', async () => {
    const { fixture, button } = await render();

    button.click();
    button.click();

    expect(fixture.componentInstance.presses()).toBe(2);
  });

  it('un doble clic emite pressed una sola vez: el segundo click llega con detail 2', async () => {
    const { fixture, button } = await render();

    // Lo que manda el navegador en un doble clic: dos click con la cuenta de clics seguidos, y después dblclick.
    for (const detail of [1, 2]) {
      button.dispatchEvent(new MouseEvent('click', { bubbles: true, detail }));
    }
    button.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, detail: 2 }));

    expect(fixture.componentInstance.presses()).toBe(1);
  });

  it('teclado: dos activaciones seguidas (click con detail 0) emiten dos veces', async () => {
    const { fixture, button } = await render();

    button.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 }));
    button.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 }));

    expect(fixture.componentInstance.presses()).toBe(2);
  });

  it('deshabilitado no emite pressed y lo anuncia con aria-disabled', async () => {
    const { fixture, button } = await render({ disabled: true });

    button.click();

    expect(fixture.componentInstance.presses()).toBe(0);
    expect(button.getAttribute('aria-disabled')).toBe('true');
  });

  it('teclado: está en el orden de Tab y recibe el foco, también deshabilitado', async () => {
    for (const disabled of [false, true]) {
      const { button } = await render({ disabled });

      button.focus();

      expect(button.tabIndex).toBe(0);
      expect(button.disabled).toBe(false);
      expect(document.activeElement).toBe(button);
    }
  });

  it('pasa de habilitado a deshabilitado cuando cambia la entrada', async () => {
    const { fixture, button } = await render();
    fixture.componentInstance.disabled.set(true);
    await fixture.whenStable();

    button.click();

    expect(fixture.componentInstance.presses()).toBe(0);
  });

  it.each<[string, { variant: ButtonVariant; disabled: boolean }]>([
    ['primario', { variant: 'primary', disabled: false }],
    ['secundario', { variant: 'secondary', disabled: false }],
    ['deshabilitado', { variant: 'primary', disabled: true }],
  ])('sin violaciones de axe-core: %s', async (_name, state) => {
    const { fixture } = await render(state);
    document.body.append(fixture.nativeElement as HTMLElement);

    const result = await axe.run(fixture.nativeElement as HTMLElement);

    expect(result.violations.map((violation) => violation.id)).toEqual([]);
  });
});
