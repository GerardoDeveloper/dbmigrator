// Pruebas adversariales del átomo botón (010 T004, §27.2, §27.4, 015 FR-041).
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';

import { Button } from './button';

@Component({
  selector: 'dbm-button-adv-host',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button],
  template: `
    <form (submit)="submits.update((n) => n + 1); $event.preventDefault()">
      <input name="q" aria-label="Buscar" />
      <dbm-button [disabled]="disabled()" (pressed)="presses.update((n) => n + 1)">{{ label() }}</dbm-button>
    </form>
  `,
})
class AdvHost {
  readonly disabled = signal(false);
  readonly label = signal('Probar conexión');
  readonly presses = signal(0);
  readonly submits = signal(0);
}

/**
 * Renderiza el anfitrión.
 *
 * @param label - Texto del botón.
 * @returns fixture y botón.
 */
async function render(label: string): Promise<{ host: AdvHost; button: HTMLButtonElement; root: HTMLElement }> {
  const fixture = TestBed.createComponent(AdvHost);
  fixture.componentInstance.label.set(label);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const button = root.querySelector('button');
  if (button === null) {
    throw new Error('sin <button>');
  }
  return { host: fixture.componentInstance, button, root };
}

describe('dbm-button (adversarial)', () => {
  it('deshabilitado: Enter, Espacio y submit del formulario no emiten pressed ni envían', async () => {
    const { host, button, root } = await render('Guardar plan');
    host.disabled.set(true);
    TestBed.tick();
    for (const key of ['Enter', ' ']) {
      button.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      button.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true }));
    }
    button.click();
    root.querySelector('form')?.requestSubmit();
    expect(host.presses()).toBe(0);
    expect(host.submits()).toBe(1);
    expect(button.getAttribute('aria-disabled')).toBe('true');
  });

  it('se rehabilita: tras deshabilitar y habilitar emite de nuevo', async () => {
    const { host, button } = await render('Guardar plan');
    host.disabled.set(true);
    TestBed.tick();
    button.click();
    host.disabled.set(false);
    TestBed.tick();
    button.click();
    expect(host.presses()).toBe(1);
    expect(button.hasAttribute('aria-disabled') ? button.getAttribute('aria-disabled') : 'false').toBe('false');
  });

  it('con Unicode difícil y texto muy largo el nombre accesible es el texto y axe no marca nada', async () => {
    const label = `Migrar ${'ñ'.repeat(5000)} e\u0301 👩🏽‍💻 \u05E9\u05DC\u05D5\u05DD`;
    const { button, root } = await render(label);
    expect(button.textContent.trim()).toBe(label);
    const result = await axe.run(root);
    expect(result.violations.map((v) => v.id)).toEqual([]);
  });

  it('sin contenido, axe lo marca (button-name): el átomo no inventa un nombre', async () => {
    const { root } = await render('');
    const result = await axe.run(root, { runOnly: ['button-name'] });
    expect(result.violations.map((v) => v.id)).toEqual(['button-name']);
  });
});
