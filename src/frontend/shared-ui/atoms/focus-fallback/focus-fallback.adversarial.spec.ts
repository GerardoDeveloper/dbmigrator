// Pruebas adversariales de la directiva dbmFocusFallback (010 T005, §27.8, WCAG 2.4.3).
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { FocusFallback } from './focus-fallback';

// Anfitrión: dos partes hermanas con el mismo respaldo, una parte anidada con su propio respaldo y texto no enfocable.
@Component({
  selector: 'dbm-focus-fallback-adv-host',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FocusFallback],
  template: `
    <h2 #heading tabindex="-1">Título</h2>
    <div #root class="root" tabindex="-1">
      @if (outer()) {
        <div class="outer" [dbmFocusFallback]="heading">
          @if (shown()) {
            <div class="part" [dbmFocusFallback]="root">
              <button type="button" class="inside">Copiar</button>
            </div>
          }
          <div #inner class="inner" tabindex="-1"></div>
        </div>
      }
      @if (sibling()) {
        <div class="sibling" [dbmFocusFallback]="root">
          <button type="button" class="sibling-button">Cerrar</button>
        </div>
      }
    </div>
    <p class="text">Texto que no se enfoca</p>
    <button type="button" class="outside">Afuera</button>
  `,
})
class Host {
  readonly outer = signal(true);
  readonly shown = signal(true);
  readonly sibling = signal(true);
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
 * Busca un elemento que tiene que existir.
 *
 * @param element - Raíz.
 * @param selector - Selector CSS.
 * @returns El elemento.
 */
function find(element: HTMLElement, selector: string): HTMLElement {
  const found = element.querySelector<HTMLElement>(selector);
  if (found === null) {
    throw new Error(`falta ${selector}`);
  }
  return found;
}

describe('dbmFocusFallback (adversarial)', () => {
  // Defecto (foco robado): el usuario hizo clic en texto no enfocable, así que el foco pasó a <body> por decisión suya
  // (focusout sin relatedTarget, igual que cuando se quita el nodo). Minutos después la parte desaparece y la directiva
  // le lleva el foco al respaldo: el lector de pantalla anuncia y la vista salta a un lugar que el usuario dejó.
  it('si el usuario sacó el foco a una zona no enfocable, no se lo lleva al respaldo al desaparecer la parte', async () => {
    const { fixture, element } = await render();
    find(element, '.inside').focus();
    // Clic en el texto: el navegador quita el foco del botón y queda en <body>.
    find(element, '.inside').blur();
    expect(document.activeElement).toBe(document.body);

    fixture.componentInstance.shown.set(false);
    await fixture.whenStable();

    expect(document.activeElement).toBe(document.body);
  });

  it('dos instancias hermanas con el mismo respaldo: solo la que tenía el foco lo mueve; la otra no lo toca', async () => {
    const { fixture, element } = await render();
    find(element, '.sibling-button').focus();

    fixture.componentInstance.shown.set(false);
    await fixture.whenStable();
    expect(document.activeElement).toBe(find(element, '.sibling-button'));

    fixture.componentInstance.sibling.set(false);
    await fixture.whenStable();
    expect(document.activeElement).toBe(find(element, '.root'));
  });

  it('anidadas: si se destruye la externa con el foco en la interna, el foco termina en el respaldo externo', async () => {
    const { fixture, element } = await render();
    find(element, '.inside').focus();

    fixture.componentInstance.outer.set(false);
    await fixture.whenStable();

    // El respaldo de la interna (.root) sigue en el DOM, así que cualquiera de los dos es aceptable, pero nunca <body>.
    expect(document.activeElement).not.toBe(document.body);
    expect([find(element, 'h2'), find(element, '.root')]).toContain(document.activeElement);
  });

  it('el foco se movió a otro elemento y volvió a la parte: al desaparecer, va al respaldo', async () => {
    const { fixture, element } = await render();
    find(element, '.inside').focus();
    find(element, '.outside').focus();
    find(element, '.inside').focus();

    fixture.componentInstance.shown.set(false);
    await fixture.whenStable();

    expect(document.activeElement).toBe(find(element, '.root'));
  });

  it('con el foco afuera, destruir todo el anfitrión no mueve el foco ni lanza', async () => {
    const { fixture, element } = await render();
    const outside = find(element, '.outside');
    outside.focus();

    fixture.destroy();

    expect(document.activeElement).toBe(outside);
  });
});
