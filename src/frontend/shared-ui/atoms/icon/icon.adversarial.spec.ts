// Pruebas adversariales de dbm-icon (010 T001, NC-010.1, §27.8): la etiqueta que llega después, la que se vacía y vuelve,
// los espacios Unicode y que el nombre de la ligadura nunca llegue al árbol de accesibilidad.
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import type { MaterialSymbol } from '@material-symbols/font-400';
import { beforeEach, describe, expect, it } from 'vitest';

import { Icon, provideIcons } from './icon';

// Anfitrión con nombre y etiqueta cambiables, como un botón que traduce su etiqueta cuando carga el catálogo.
@Component({
  selector: 'dbm-icon-adversarial-host',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  template: `<button type="button"><dbm-icon [name]="name()" [label]="label()" /></button>`,
})
class Host {
  readonly name = signal<MaterialSymbol>('delete');
  readonly label = signal('');
}

async function render(): Promise<{ fixture: ComponentFixture<Host>; icon: HTMLElement; button: HTMLElement }> {
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  document.body.append(root);
  const icon = root.querySelector<HTMLElement>('dbm-icon');
  const button = root.querySelector<HTMLElement>('button');
  if (icon === null || button === null) {
    throw new Error('no se dibujó el anfitrión');
  }
  return { fixture, icon, button };
}

describe('dbm-icon (adversarial)', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideIcons()] });
  });

  it('una etiqueta que llega después lo vuelve imagen con nombre, y al vaciarse vuelve a decorativo', async () => {
    const { fixture, icon } = await render();
    expect(icon.getAttribute('aria-hidden')).toBe('true');

    fixture.componentInstance.label.set('Borrar conexión');
    await fixture.whenStable();
    expect([icon.getAttribute('role'), icon.getAttribute('aria-label'), icon.hasAttribute('aria-hidden')]).toEqual([
      'img',
      'Borrar conexión',
      false,
    ]);

    fixture.componentInstance.label.set('');
    await fixture.whenStable();
    expect([icon.hasAttribute('role'), icon.hasAttribute('aria-label'), icon.getAttribute('aria-hidden')]).toEqual([
      false,
      false,
      'true',
    ]);
  });

  // Espacios que trim() reconoce (NBSP, tabulador, salto, espacio ideográfico): siguen siendo «solo espacios».
  it.each(['\u00A0', '\t\n', '\u3000', ' \u2003 '])(
    'una etiqueta de espacios Unicode (%j) lo deja decorativo',
    async (label) => {
      const { fixture, icon } = await render();
      fixture.componentInstance.label.set(label);
      await fixture.whenStable();

      expect(icon.getAttribute('aria-hidden')).toBe('true');
      expect(icon.hasAttribute('aria-label')).toBe(false);
    },
  );

  it('con una etiqueta en RTL, con emoji y combinantes, la pasa tal cual como nombre', async () => {
    const { fixture, icon } = await render();
    const label = 'حذف 🗑️ e\u0301';
    fixture.componentInstance.label.set(label);
    await fixture.whenStable();

    expect(icon.getAttribute('aria-label')).toBe(label);
  });

  it('el nombre de la ligadura no aparece como texto del DOM: el nombre del botón no dice «delete»', async () => {
    const { button } = await render();

    expect(button.textContent.trim()).toBe('');
  });
});
