// Pruebas adversariales de dbm-tabs (010 T019, FR-013, WAI-ARIA APG Tabs con activación manual): pestañas que se
// quitan, insertan, reordenan o deshabilitan en vivo; todas deshabilitadas; más de 9; foco dentro del panel; dos grupos
// con ids únicos; Unicode difícil en las etiquetas y límites de activateNumber.
import { ChangeDetectionStrategy, Component, signal, viewChild } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { afterEach, describe, expect, it } from 'vitest';

import { Tab } from './tab';
import { Tabs } from './tabs';

interface Item {
  readonly label: string;
  readonly disabled?: boolean;
}

// Anfitrión con dos grupos: el primero con pestañas en vivo y un campo por panel; el segundo fijo, para los ids.
@Component({
  selector: 'dbm-tabs-adv-host',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Tabs, Tab],
  template: `
    <dbm-tabs label="Secciones" data-group="a">
      @for (item of items(); track item.label) {
        <ng-template dbmTab [label]="item.label" [disabled]="item.disabled ?? false">
          <input [attr.data-tab]="item.label" />
        </ng-template>
      }
    </dbm-tabs>
    <dbm-tabs label="Otro" data-group="b">
      <ng-template dbmTab label="Uno">B1</ng-template>
      <ng-template dbmTab label="Dos">B2</ng-template>
    </dbm-tabs>
  `,
})
class Host {
  readonly items = signal<readonly Item[]>([{ label: 'Uno' }, { label: 'Dos' }, { label: 'Tres' }]);
  readonly tabs = viewChild.required(Tabs);
}

/**
 * Dibuja el anfitrión en el documento.
 *
 * @param items - Pestañas del primer grupo.
 * @returns El fixture y su elemento.
 */
async function render(items?: readonly Item[]): Promise<{ fixture: ComponentFixture<Host>; root: HTMLElement }> {
  const fixture = TestBed.createComponent(Host);
  if (items !== undefined) {
    fixture.componentInstance.items.set(items);
  }
  const root = fixture.nativeElement as HTMLElement;
  document.body.append(root);
  await fixture.whenStable();
  return { fixture, root };
}

const group = (root: HTMLElement, name = 'a'): HTMLElement =>
  root.querySelector<HTMLElement>(`[data-group="${name}"]`) ?? root;
const tabsOf = (root: HTMLElement, name = 'a'): HTMLButtonElement[] => [
  ...group(root, name).querySelectorAll<HTMLButtonElement>(':scope > [role="tablist"] > [role="tab"]'),
];
const panelsOf = (root: HTMLElement, name = 'a'): HTMLElement[] => [
  ...group(root, name).querySelectorAll<HTMLElement>(':scope > [role="tabpanel"]'),
];
const selected = (root: HTMLElement): string | undefined =>
  tabsOf(root)
    .find((tab) => tab.getAttribute('aria-selected') === 'true')
    ?.textContent.trim();
const labels = (count: number): Item[] => Array.from({ length: count }, (_, i) => ({ label: `P${String(i + 1)}` }));

/**
 * Manda una tecla desde el elemento enfocado y deja que la vista se actualice.
 *
 * @param fixture - Fixture.
 * @param key - `KeyboardEvent.key`.
 * @returns El evento.
 */
async function key(fixture: ComponentFixture<Host>, key: string): Promise<KeyboardEvent> {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  (document.activeElement ?? document.body).dispatchEvent(event);
  await fixture.whenStable();
  return event;
}

afterEach(() => {
  document.body.replaceChildren();
});

describe('dbm-tabs adversarial: pestañas en vivo', () => {
  it('insertar una pestaña antes de la activa no cambia cuál está activa', async () => {
    const { fixture, root } = await render();
    tabsOf(root)[1]?.click();
    await fixture.whenStable();

    fixture.componentInstance.items.set([{ label: 'Cero' }, { label: 'Uno' }, { label: 'Dos' }, { label: 'Tres' }]);
    await fixture.whenStable();

    expect(selected(root)).toBe('3 Dos');
  });

  it('reordenar conserva la activa y renumera por posición', async () => {
    const { fixture, root } = await render();
    tabsOf(root)[0]?.click();
    await fixture.whenStable();

    fixture.componentInstance.items.set([{ label: 'Tres' }, { label: 'Dos' }, { label: 'Uno' }]);
    await fixture.whenStable();

    expect(selected(root)).toBe('3 Uno');
    expect(fixture.componentInstance.tabs().activateNumber(1)).toBe(true);
    await fixture.whenStable();
    expect(selected(root)).toBe('1 Tres');
  });

  it('quitar la activa con el foco en su botón deja el foco en la lista y las flechas siguen andando', async () => {
    const { fixture, root } = await render();
    tabsOf(root)[1]?.focus();
    tabsOf(root)[1]?.click();
    await fixture.whenStable();

    fixture.componentInstance.items.set([{ label: 'Uno' }, { label: 'Tres' }]);
    await fixture.whenStable();
    await Promise.resolve();

    expect(document.activeElement?.getAttribute('role')).toBe('tablist');
    expect(selected(root)).toBe('1 Uno');
    await key(fixture, 'ArrowRight');
    expect(document.activeElement?.textContent.trim()).toBe('2 Tres');
  });

  it('deshabilitar la activa con el foco en un campo de su panel no deja el foco dentro de un panel oculto', async () => {
    const { fixture, root } = await render();
    tabsOf(root)[1]?.click();
    await fixture.whenStable();
    root.querySelector<HTMLInputElement>('[data-tab="Dos"]')?.focus();

    fixture.componentInstance.items.set([{ label: 'Uno' }, { label: 'Dos', disabled: true }, { label: 'Tres' }]);
    await fixture.whenStable();
    await Promise.resolve();

    expect(selected(root)).toBe('1 Uno');
    // WCAG 2.4.3: el foco no puede quedar en un control oculto (en Chromium se va a <body> y se pierde).
    const hiddenPanel = panelsOf(root).find((panel) => panel.hidden && panel.contains(document.activeElement));
    expect(hiddenPanel).toBeUndefined();
  });

  it('todas deshabilitadas: ninguna activa, la primera alcanzable con Tab; al habilitar una, pasa a activa', async () => {
    const { fixture, root } = await render(labels(3).map((item) => ({ ...item, disabled: true })));

    expect(selected(root)).toBeUndefined();
    expect(tabsOf(root).map((tab) => tab.tabIndex)).toEqual([0, -1, -1]);
    expect(panelsOf(root).every((panel) => panel.hidden)).toBe(true);
    expect(fixture.componentInstance.tabs().activateNext()).toBe(false);
    expect(fixture.componentInstance.tabs().activatePrevious()).toBe(false);
    tabsOf(root)[0]?.focus();
    await key(fixture, 'ArrowRight');
    await key(fixture, 'End');

    fixture.componentInstance.items.set([
      { label: 'P1', disabled: true },
      { label: 'P2' },
      { label: 'P3', disabled: true },
    ]);
    await fixture.whenStable();

    expect(selected(root)).toBe('2 P2');
    expect(tabsOf(root).map((tab) => tab.tabIndex)).toEqual([-1, 0, -1]);
  });

  it('vaciar el grupo y volver a llenarlo no rompe nada', async () => {
    const { fixture, root } = await render();
    fixture.componentInstance.items.set([]);
    await fixture.whenStable();
    expect(tabsOf(root)).toEqual([]);
    expect(fixture.componentInstance.tabs().activateNumber(1)).toBe(false);

    fixture.componentInstance.items.set(labels(2));
    await fixture.whenStable();
    expect(selected(root)).toBe('1 P1');
  });
});

describe('dbm-tabs adversarial: límites y teclado (APG, activación manual)', () => {
  it('con 12 pestañas solo las 9 primeras llevan número; End y las flechas alcanzan la 12', async () => {
    const { fixture, root } = await render(labels(12));
    const numbers = tabsOf(root).map((tab) => tab.querySelector('.number')?.textContent.trim() ?? null);

    expect(numbers).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', null, null, null]);
    tabsOf(root)[0]?.focus();
    await key(fixture, 'End');
    expect(document.activeElement?.textContent.trim()).toBe('P12');
    await key(fixture, 'ArrowRight');
    expect(document.activeElement?.textContent.trim()).toBe('1 P1');
    await key(fixture, 'ArrowLeft');
    expect(document.activeElement?.textContent.trim()).toBe('P12');
    // Activación manual: mover el foco no cambia la activa.
    expect(selected(root)).toBe('1 P1');
  });

  it('activateNumber rechaza 0, negativos, NaN, ±Infinity, fraccionarios, 10 y -0 no es la 1', async () => {
    const { fixture } = await render(labels(12));
    const tabs = fixture.componentInstance.tabs();

    for (const n of [0, -0, -1, Number.NaN, Infinity, -Infinity, 1.5, 10, 12]) {
      expect(tabs.activateNumber(n)).toBe(false);
    }
    expect(tabs.activateNumber(9)).toBe(true);
  });

  it('las flechas saltean las deshabilitadas y dan la vuelta; Home y End van a la primera y última habilitadas', async () => {
    const { fixture, root } = await render([
      { label: 'P1', disabled: true },
      { label: 'P2' },
      { label: 'P3', disabled: true },
      { label: 'P4' },
      { label: 'P5', disabled: true },
    ]);
    tabsOf(root)[1]?.focus();

    await key(fixture, 'ArrowRight');
    expect(document.activeElement?.textContent.trim()).toBe('4 P4');
    await key(fixture, 'ArrowRight');
    expect(document.activeElement?.textContent.trim()).toBe('2 P2');
    await key(fixture, 'Home');
    expect(document.activeElement?.textContent.trim()).toBe('2 P2');
    await key(fixture, 'End');
    expect(document.activeElement?.textContent.trim()).toBe('4 P4');
  });

  it('cambiar de pestaña conserva lo tipeado en los paneles ocultos (historia 6, escenario 7)', async () => {
    const { fixture, root } = await render();
    const first = root.querySelector<HTMLInputElement>('[data-tab="Uno"]');
    if (first !== null) {
      first.value = 'á\u0301 🧪 مرحبا';
    }

    tabsOf(root)[2]?.click();
    await fixture.whenStable();
    tabsOf(root)[0]?.click();
    await fixture.whenStable();

    expect(root.querySelector<HTMLInputElement>('[data-tab="Uno"]')).toBe(first);
    expect(first?.value).toBe('á\u0301 🧪 مرحبا');
  });

  it('los paneles inactivos quedan fuera del orden de Tab y del árbol de accesibilidad (hidden)', async () => {
    const { root } = await render();

    const inactive = panelsOf(root).filter((panel) => panel.getAttribute('aria-labelledby') !== tabsOf(root)[0]?.id);
    expect(inactive.length).toBe(2);
    expect(inactive.every((panel) => panel.hidden)).toBe(true);
  });

  it('dos grupos: ids únicos en el documento y cada aria-controls apunta a su tabpanel', async () => {
    const { root } = await render();
    const all = [...tabsOf(root, 'a'), ...tabsOf(root, 'b')];
    const ids = [...document.querySelectorAll('[id]')].map((element) => element.id);

    expect(new Set(ids).size).toBe(ids.length);
    for (const tab of all) {
      const panel = document.getElementById(tab.getAttribute('aria-controls') ?? '');
      expect(panel?.getAttribute('role')).toBe('tabpanel');
      expect(panel?.getAttribute('aria-labelledby')).toBe(tab.id);
    }
  });

  it('etiquetas con Unicode difícil (combinantes, emoji, RTL, NUL, BOM) se muestran tal cual y siguen numeradas', async () => {
    const hard = ['e\u0301', '👩‍👩‍👧‍👦', 'עברית', 'a\u0000b', '\uFEFFbom'];
    const { root } = await render(hard.map((label) => ({ label })));

    expect(tabsOf(root).map((tab) => tab.querySelector('.number')?.textContent.trim())).toEqual([
      '1',
      '2',
      '3',
      '4',
      '5',
    ]);
    expect(tabsOf(root)[2]?.textContent).toContain('עברית');
  });
});
