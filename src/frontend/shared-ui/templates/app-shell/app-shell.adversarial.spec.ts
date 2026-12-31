// Pruebas adversariales de la plantilla dbm-app-shell (001 T014, §27.3): barra de acciones con contenido proyectado
// dinámico, textos enormes o con Unicode difícil, ids raros y teclado.
import { ChangeDetectionStrategy, Component, signal, viewChild } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';

import { AppShell } from './app-shell';

// Anfitrión con acciones por @if y por @for, textos y id configurables.
@Component({
  selector: 'dbm-app-shell-adversarial-host',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AppShell],
  template: `
    <dbm-app-shell [skipLinkLabel]="label()" [navLabel]="label()" [toggleLabel]="label()" [contentId]="contentId()">
      <span dbmShellTop>{{ label() }}</span>
      <ul dbmShellNav>
        <li>
          <a href="/">{{ label() }}</a>
        </li>
      </ul>
      <h1>{{ label() }}</h1>
      @if (withAction()) {
        <button dbmShellActions type="button">Siguiente</button>
      }
      @for (action of actions(); track action) {
        <button dbmShellActions type="button">{{ action }}</button>
      }
    </dbm-app-shell>
  `,
})
class Host {
  readonly label = signal('Texto');
  readonly contentId = signal('dbm-main-content');
  readonly withAction = signal(false);
  readonly actions = signal<readonly string[]>([]);
  readonly shell = viewChild.required(AppShell);
}

/**
 * Renderiza el anfitrión y lo cuelga del documento.
 *
 * @returns Fixture y elemento.
 */
async function render(): Promise<{ fixture: ComponentFixture<Host>; element: HTMLElement }> {
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const element = fixture.nativeElement as HTMLElement;
  document.body.append(element);
  return { fixture, element };
}

/**
 * Si la barra de acciones está vacía (y por lo tanto no se dibuja).
 *
 * @param element - Anfitrión.
 * @returns `true` si `:empty`.
 */
function actionBarEmpty(element: HTMLElement): boolean {
  return element.querySelector('.action-bar')?.matches(':empty') ?? false;
}

describe('AppShell (adversarial)', () => {
  it('acciones que aparecen y desaparecen (@if) dejan la barra vacía otra vez', async () => {
    const { fixture, element } = await render();
    for (const on of [true, false, true, false]) {
      fixture.componentInstance.withAction.set(on);
      await fixture.whenStable();
      expect(actionBarEmpty(element)).toBe(!on);
    }
  });

  it('acciones por @for: con la lista vacía la barra no se dibuja; con elementos, sí y en la barra', async () => {
    const { fixture, element } = await render();
    expect(actionBarEmpty(element)).toBe(true);

    fixture.componentInstance.actions.set(['Uno', 'Dos']);
    await fixture.whenStable();
    expect(element.querySelectorAll('.action-bar button')).toHaveLength(2);

    fixture.componentInstance.actions.set([]);
    await fixture.whenStable();
    expect(actionBarEmpty(element)).toBe(true);
  });

  it('textos larguísimos, RTL, combinantes, emoji, NUL y BOM se muestran como texto y pasan axe', async () => {
    const { fixture, element } = await render();
    const hard = `${'x'.repeat(5_000)} שלום e\u0301 👩‍👩‍👧 \u0000\uFEFF<img src=x onerror=alert(1)>`;
    fixture.componentInstance.label.set(hard);
    await fixture.whenStable();

    expect(element.querySelector('img')).toBeNull();
    expect(element.querySelector('nav')?.getAttribute('aria-label')).toBe(hard);
    const results = await axe.run(element, { rules: { region: { enabled: false } } });
    expect(results.violations.map((violation) => violation.id)).toEqual([]);
  });

  it('contentId vacío: el enlace «Saltar al contenido» no puede apuntar a «#» (no lleva al main)', async () => {
    const { fixture, element } = await render();
    fixture.componentInstance.contentId.set('');
    await fixture.whenStable();

    const href = element.querySelector('.skip-link')?.getAttribute('href');
    const main = element.querySelector('main');
    expect(href).not.toBe('#');
    expect(main?.id).not.toBe('');
  });

  it('contentId con espacios o Unicode: el enlace sigue llevando al main', async () => {
    const { fixture, element } = await render();
    for (const id of ['main content', 'contenido-ñ', '🙂']) {
      fixture.componentInstance.contentId.set(id);
      await fixture.whenStable();
      const href = element.querySelector('.skip-link')?.getAttribute('href') ?? '';
      const target = document.getElementById(decodeURIComponent(href.slice(1)));
      expect(target).toBe(element.querySelector('main'));
      expect(element.querySelector('nav button')?.getAttribute('aria-controls')).toBe(`${id}-nav`);
    }
  });

  it('focusContent repetido y con la barra colapsada sigue dejando el foco en el main', async () => {
    const { fixture, element } = await render();
    fixture.componentInstance.shell().collapsed.set(true);
    await fixture.whenStable();

    fixture.componentInstance.shell().focusContent();
    fixture.componentInstance.shell().focusContent();

    expect(document.activeElement).toBe(element.querySelector('main'));
  });
});
