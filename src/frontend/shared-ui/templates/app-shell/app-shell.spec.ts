import { ChangeDetectionStrategy, Component, signal, viewChild } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';

import { AppShell } from './app-shell';

// Anfitrión: la plantilla con sus cuatro ranuras, la barra de acciones opcional y la barra lateral enlazada en dos
// sentidos.
@Component({
  selector: 'dbm-app-shell-host',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AppShell],
  template: `
    <dbm-app-shell
      skipLinkLabel="Saltar al contenido"
      navLabel="Navegación principal"
      toggleLabel="Menú"
      [(collapsed)]="collapsed"
    >
      <span dbmShellTop>Marca</span>
      <ul dbmShellNav>
        <li><a href="/">Inicio</a></li>
      </ul>
      <h1>Contenido</h1>
      @if (withActions()) {
        <button dbmShellActions type="button">Siguiente</button>
      }
    </dbm-app-shell>
  `,
})
class Host {
  readonly collapsed = signal(false);
  readonly withActions = signal(false);
  readonly shell = viewChild.required(AppShell);
}

interface Rendered {
  readonly fixture: ComponentFixture<Host>;
  readonly element: HTMLElement;
  readonly toggle: HTMLButtonElement;
}

/**
 * Renderiza el anfitrión, lo cuelga del documento (para el foco y axe) y devuelve el botón de la barra lateral.
 *
 * @param state - Estado inicial.
 * @returns El fixture, el elemento y el botón.
 */
async function render(state: { collapsed?: boolean; withActions?: boolean } = {}): Promise<Rendered> {
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.collapsed.set(state.collapsed ?? false);
  fixture.componentInstance.withActions.set(state.withActions ?? false);
  await fixture.whenStable();
  const element = fixture.nativeElement as HTMLElement;
  document.body.append(element);
  const toggle = element.querySelector<HTMLButtonElement>('nav button');
  if (toggle === null) {
    throw new Error('dbm-app-shell no dibujó el botón de la barra lateral');
  }
  return { fixture, element, toggle };
}

describe('dbm-app-shell (plantilla)', () => {
  it('pone cada ranura en su landmark: banner, navegación con nombre y main', async () => {
    const { element } = await render();

    expect(element.querySelector('header')?.textContent).toContain('Marca');
    expect(element.querySelector('nav')?.getAttribute('aria-label')).toBe('Navegación principal');
    expect(element.querySelector('nav a')?.textContent).toBe('Inicio');
    expect(element.querySelectorAll('main')).toHaveLength(1);
    expect(element.querySelector('main h1')?.textContent).toBe('Contenido');
  });

  it('el primer elemento con foco es «Saltar al contenido» y apunta al main, que acepta el foco', async () => {
    const { element } = await render();
    const skip = element.querySelector('a');
    const main = element.querySelector('main');

    expect(skip?.textContent.trim()).toBe('Saltar al contenido');
    expect(skip?.getAttribute('href')).toBe(`#${main?.id ?? ''}`);
    expect(main?.id).toBe('dbm-main-content');
    expect(main?.tabIndex).toBe(-1);
  });

  it('expandida: el botón dice aria-expanded=true y controla el contenido visible', async () => {
    const { element, toggle } = await render();
    const controlled = element.querySelector<HTMLElement>(`#${toggle.getAttribute('aria-controls') ?? ''}`);

    expect(toggle.type).toBe('button');
    expect(toggle.textContent.trim()).toBe('Menú');
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(controlled?.hidden).toBe(false);
    expect(controlled?.textContent).toContain('Inicio');
  });

  it('al activar el botón colapsa y vuelve a expandir, y avisa por collapsedChange', async () => {
    const { fixture, element, toggle } = await render();

    toggle.click();
    await fixture.whenStable();

    expect(fixture.componentInstance.collapsed()).toBe(true);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(element.querySelector<HTMLElement>('.side-content')?.hidden).toBe(true);

    toggle.click();
    await fixture.whenStable();

    expect(fixture.componentInstance.collapsed()).toBe(false);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
  });

  it('el estado colapsado no depende del color: cambia aria-expanded y la clase de la flecha', async () => {
    const { toggle } = await render({ collapsed: true });

    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(toggle.classList.contains('collapsed')).toBe(true);
  });

  it('teclado: el botón es nativo, está en el orden de Tab y conserva el foco al alternar', async () => {
    const { fixture, toggle } = await render();

    toggle.focus();
    toggle.click();
    await fixture.whenStable();

    expect(toggle.tabIndex).toBe(0);
    expect(document.activeElement).toBe(toggle);
  });

  it('sin acciones no dibuja la barra de acciones; con acciones la muestra dentro del main', async () => {
    const empty = await render();
    expect(empty.element.querySelector('.action-bar')?.matches(':empty')).toBe(true);

    const full = await render({ withActions: true });
    expect(full.element.querySelector('main .action-bar button')?.textContent).toBe('Siguiente');
  });

  it('focusContent pone el foco en el main', async () => {
    const { fixture, element } = await render();

    fixture.componentInstance.shell().focusContent();

    expect(document.activeElement).toBe(element.querySelector('main'));
  });

  it.each([
    ['expandida', { collapsed: false }],
    ['colapsada', { collapsed: true }],
    ['con acciones', { withActions: true }],
  ])('sin violaciones de axe-core: %s', async (_name, state) => {
    const { element } = await render(state);

    const result = await axe.run(element);

    expect(result.violations.map((violation) => violation.id)).toEqual([]);
  });
});
