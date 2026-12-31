import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import type { MaterialSymbol } from '@material-symbols/font-400';
import axe from 'axe-core';
import { beforeEach, describe, expect, it } from 'vitest';

import { Icon, provideIcons } from './icon';

// Anfitrión: el átomo junto a un texto, como lo usaría un botón o una fila, con nombre y etiqueta cambiables.
@Component({
  selector: 'dbm-icon-host',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  template: `<p><dbm-icon [name]="name()" [label]="label()" /> {{ caption() }}</p>`,
})
class IconHost {
  readonly name = signal<MaterialSymbol>('database');
  readonly label = signal('');
  readonly caption = signal('Origen');
}

/**
 * Renderiza el anfitrión con una etiqueta y lo cuelga del documento.
 *
 * @param label - Etiqueta del ícono.
 * @returns El fixture, el átomo y su mat-icon.
 */
async function render(
  label = '',
): Promise<{ fixture: ComponentFixture<IconHost>; icon: HTMLElement; glyph: HTMLElement }> {
  const fixture = TestBed.createComponent(IconHost);
  fixture.componentInstance.label.set(label);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  document.body.append(root);
  const icon = root.querySelector<HTMLElement>('dbm-icon');
  const glyph = root.querySelector<HTMLElement>('dbm-icon mat-icon');
  if (icon === null || glyph === null) {
    throw new Error('no se dibujó dbm-icon');
  }
  return { fixture, icon, glyph };
}

describe('dbm-icon (átomo)', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideIcons()] });
  });

  it('dibuja el símbolo como ligadura de Material Symbols Outlined', async () => {
    const { glyph } = await render();

    expect(glyph.getAttribute('fontIcon')).toBe('database');
    expect(glyph.classList).toContain('material-symbols-outlined');
    expect(glyph.classList).toContain('mat-ligature-font');
    expect(glyph.classList).not.toContain('database');
  });

  it('sin etiqueta es decorativo: fuera del árbol de accesibilidad, sin rol ni nombre', async () => {
    const { icon } = await render();

    expect(icon.getAttribute('aria-hidden')).toBe('true');
    expect(icon.hasAttribute('role')).toBe(false);
    expect(icon.hasAttribute('aria-label')).toBe(false);
  });

  it('con etiqueta es una imagen con nombre, y el nombre de la ligadura nunca se lee', async () => {
    const { icon, glyph } = await render('Base de origen');

    expect(icon.getAttribute('role')).toBe('img');
    expect(icon.getAttribute('aria-label')).toBe('Base de origen');
    expect(icon.hasAttribute('aria-hidden')).toBe(false);
    expect(glyph.getAttribute('aria-hidden')).toBe('true');
  });

  it.each(['', '   '])('una etiqueta vacía o de espacios (%j) lo deja decorativo', async (label) => {
    const { icon } = await render(label);

    expect(icon.getAttribute('aria-hidden')).toBe('true');
    expect(icon.hasAttribute('role')).toBe(false);
  });

  it('sigue los cambios de nombre y de etiqueta', async () => {
    const { fixture, icon, glyph } = await render('Base de origen');
    fixture.componentInstance.name.set('delete');
    fixture.componentInstance.label.set('');
    await fixture.whenStable();

    expect(glyph.getAttribute('fontIcon')).toBe('delete');
    expect(icon.getAttribute('aria-hidden')).toBe('true');
  });

  it('no es enfocable: el teclado lo saltea', async () => {
    const { icon } = await render('Base de origen');

    expect(icon.querySelector('[tabindex], button, a, input')).toBeNull();
    expect(icon.tabIndex).toBe(-1);
  });

  it.each(['', 'Base de origen'])('sin violaciones de axe-core (etiqueta %j)', async (label) => {
    const { fixture } = await render(label);

    const result = await axe.run(fixture.nativeElement as HTMLElement);

    expect(result.violations.map((violation) => violation.id)).toEqual([]);
  });
});
