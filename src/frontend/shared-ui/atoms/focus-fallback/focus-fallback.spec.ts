import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import axe from 'axe-core';
import { describe, expect, it, vi } from 'vitest';

import { FocusFallback } from './focus-fallback';

// Anfitrión: una parte que aparece y desaparece con dos botones, el respaldo y un botón de afuera.
@Component({
  selector: 'dbm-focus-fallback-host',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FocusFallback],
  template: `
    <div #root class="root" tabindex="-1">
      @if (shown()) {
        <div class="part" [dbmFocusFallback]="root">
          <button type="button" class="first">Copiar</button>
          <button type="button" class="second">Cerrar</button>
        </div>
      }
    </div>
    <button type="button" class="outside">Afuera</button>
  `,
})
class Host {
  readonly shown = signal(true);
}

interface Rendered {
  readonly fixture: ComponentFixture<Host>;
  readonly element: HTMLElement;
}

/**
 * Renderiza el anfitrión colgado del documento, con la parte visible.
 *
 * @returns El fixture y su elemento.
 */
async function render(): Promise<Rendered> {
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

/**
 * Oculta la parte y espera el redibujo.
 *
 * @param rendered - Lo que devolvió `render`.
 */
async function hide({ fixture }: Rendered): Promise<void> {
  fixture.componentInstance.shown.set(false);
  await fixture.whenStable();
}

describe('dbmFocusFallback (directiva)', () => {
  it('si la parte desaparece con el foco adentro, el foco pasa al respaldo', async () => {
    const rendered = await render();
    find(rendered.element, '.first').focus();

    await hide(rendered);

    expect(document.activeElement).toBe(find(rendered.element, '.root'));
  });

  it('el foco que se movió dentro de la parte también cuenta', async () => {
    const rendered = await render();
    find(rendered.element, '.first').focus();
    find(rendered.element, '.second').focus();

    await hide(rendered);

    expect(document.activeElement).toBe(find(rendered.element, '.root'));
  });

  it('si el foco ya se fue a otro elemento, no lo toca', async () => {
    const rendered = await render();
    find(rendered.element, '.first').focus();
    find(rendered.element, '.outside').focus();

    await hide(rendered);

    expect(document.activeElement).toBe(find(rendered.element, '.outside'));
  });

  it('si la parte nunca tuvo el foco, no lo toca', async () => {
    const rendered = await render();
    find(rendered.element, '.outside').focus();

    await hide(rendered);

    expect(document.activeElement).toBe(find(rendered.element, '.outside'));
  });

  it('un focusout sin destino (cambio de ventana) no cuenta como salida', async () => {
    const rendered = await render();
    const first = find(rendered.element, '.first');
    first.focus();
    first.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: null }));

    await hide(rendered);

    expect(document.activeElement).toBe(find(rendered.element, '.root'));
  });

  // Lo que hace Chromium al quitar el nodo con foco (medido): un focusout sin destino durante la remoción, con el nodo
  // todavía conectado y el foco ya en <body>. Se reproduce con blur() y la remoción en el mismo turno, sin microtareas.
  it('focusout sin destino durante la remoción (Chromium): el foco pasa al respaldo', async () => {
    const rendered = await render();
    const first = find(rendered.element, '.first');
    first.focus();
    first.blur();
    rendered.fixture.componentInstance.shown.set(false);
    rendered.fixture.detectChanges();

    expect(document.activeElement).toBe(find(rendered.element, '.root'));
    await rendered.fixture.whenStable();
  });

  it('el respaldo toma el foco sin desplazar la vista (preventScroll)', async () => {
    const rendered = await render();
    const root = find(rendered.element, '.root');
    const focus = vi.spyOn(root, 'focus');
    find(rendered.element, '.first').focus();

    await hide(rendered);

    expect(focus).toHaveBeenCalledExactlyOnceWith({ preventScroll: true });
  });

  it('teclado: la parte vuelve a aparecer y desaparecer sin dejar el foco en body', async () => {
    const rendered = await render();
    for (let round = 0; round < 3; round += 1) {
      find(rendered.element, '.second').focus();
      await hide(rendered);
      expect(document.activeElement).not.toBe(document.body);
      rendered.fixture.componentInstance.shown.set(true);
      await rendered.fixture.whenStable();
    }
  });

  it('sin violaciones de axe-core', async () => {
    const { element } = await render();

    const result = await axe.run(element, { rules: { region: { enabled: false } } });

    expect(result.violations.map((violation) => violation.id)).toEqual([]);
  });
});
