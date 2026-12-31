// 010 T019, FR-013: prueba aislada de dbm-tabs (WAI-ARIA Tabs con activación manual): roles, teclado, tabindex
// itinerante, números visibles, deshabilitadas, pestañas en vivo, conservación de los paneles y axe-core.
import { ChangeDetectionStrategy, Component, signal, viewChild } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import axe from 'axe-core';
import { afterEach, describe, expect, it } from 'vitest';

import { Tab } from './tab';
import { NUMBERED_TABS, Tabs } from './tabs';

/** Una pestaña del anfitrión. */
interface Item {
  readonly label: string;
  readonly disabled?: boolean;
}

// Anfitrión: la lista de pestañas es una señal, como en una página que agrega o quita pestañas en vivo.
@Component({
  selector: 'dbm-tabs-host',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Tabs, Tab],
  template: `
    <dbm-tabs label="Secciones" [keyShortcuts]="keys()">
      @for (item of items(); track item.label) {
        <ng-template dbmTab [label]="item.label" [disabled]="item.disabled ?? false">
          <label>Campo {{ item.label }} <input [attr.data-tab]="item.label" /></label>
        </ng-template>
      }
    </dbm-tabs>
  `,
})
class TabsHost {
  readonly items = signal<readonly Item[]>([{ label: 'Uno' }, { label: 'Dos' }, { label: 'Tres' }]);
  readonly keys = signal<readonly string[]>([]);
  readonly tabs = viewChild.required(Tabs);
}

interface Rendered {
  readonly fixture: ComponentFixture<TabsHost>;
  readonly root: HTMLElement;
}

/**
 * Dibuja el anfitrión en el documento (para el foco) con las pestañas pedidas.
 *
 * @param items - Pestañas; por defecto, tres habilitadas.
 * @returns El fixture y su elemento.
 */
async function render(items?: readonly Item[]): Promise<Rendered> {
  const fixture = TestBed.createComponent(TabsHost);
  if (items !== undefined) {
    fixture.componentInstance.items.set(items);
  }
  const root = fixture.nativeElement as HTMLElement;
  document.body.append(root);
  await fixture.whenStable();
  return { fixture, root };
}

const tabs = (root: HTMLElement): HTMLButtonElement[] => [...root.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
const panels = (root: HTMLElement): HTMLElement[] => [...root.querySelectorAll<HTMLElement>('[role="tabpanel"]')];
const selected = (root: HTMLElement): string | undefined =>
  tabs(root)
    .find((tab) => tab.getAttribute('aria-selected') === 'true')
    ?.textContent.trim();
const visiblePanel = (root: HTMLElement): HTMLElement | undefined => panels(root).find((panel) => !panel.hidden);
const labels = (count: number): Item[] => Array.from({ length: count }, (_, i) => ({ label: `P${String(i + 1)}` }));

/**
 * Manda una tecla a la pestaña que tiene el foco.
 *
 * @param key - `KeyboardEvent.key`.
 * @param init - Modificadores.
 * @returns El evento, para mirar `defaultPrevented`.
 */
function key(key: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
  (document.activeElement ?? document.body).dispatchEvent(event);
  return event;
}

afterEach(() => {
  document.body.replaceChildren();
});

describe('dbm-tabs (organismo): estructura WAI-ARIA', () => {
  it('lista, pestañas y paneles con sus roles y referencias cruzadas', async () => {
    const { root } = await render();
    const list = root.querySelector('[role="tablist"]');

    expect(list?.getAttribute('aria-label')).toBe('Secciones');
    expect(tabs(root)).toHaveLength(3);
    tabs(root).forEach((tab, i) => {
      const panel = panels(root)[i];
      expect(tab.getAttribute('aria-controls')).toBe(panel?.id);
      expect(panel?.getAttribute('aria-labelledby')).toBe(tab.id);
      expect(tab.type).toBe('button');
    });
    expect(new Set(tabs(root).map((tab) => tab.id)).size).toBe(3);
  });

  it('activa la primera habilitada, y solo esa está en el orden de Tab', async () => {
    const { root } = await render([{ label: 'Uno', disabled: true }, { label: 'Dos' }, { label: 'Tres' }]);

    expect(selected(root)).toBe('2 Dos');
    expect(tabs(root).map((tab) => tab.tabIndex)).toEqual([-1, 0, -1]);
    expect(visiblePanel(root)?.getAttribute('aria-labelledby')).toBe(tabs(root)[1]?.id);
    expect(tabs(root)[0]?.getAttribute('aria-disabled')).toBe('true');
  });

  it('las primeras 9 muestran su número como texto; la 10 en adelante, no', async () => {
    const { root } = await render(labels(NUMBERED_TABS + 2));
    const numbers = tabs(root).map((tab) => tab.querySelector('.number')?.textContent.trim() ?? null);

    expect(numbers).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', null, null]);
    expect(tabs(root)[9]?.textContent.trim()).toBe('P10');
  });

  it('declara aria-keyshortcuts solo en las numeradas', async () => {
    const { fixture, root } = await render(labels(NUMBERED_TABS + 1));
    fixture.componentInstance.keys.set(Array.from({ length: 10 }, (_, i) => `Control+${String(i + 1)}`));
    await fixture.whenStable();

    expect(tabs(root)[0]?.getAttribute('aria-keyshortcuts')).toBe('Control+1');
    expect(tabs(root)[8]?.getAttribute('aria-keyshortcuts')).toBe('Control+9');
    expect(tabs(root)[9]?.hasAttribute('aria-keyshortcuts')).toBe(false);
  });

  it('sin pestañas no dibuja una lista vacía', async () => {
    const { root } = await render([]);

    expect(root.querySelector('[role="tablist"]')).toBeNull();
  });
});

describe('dbm-tabs: teclado (activación manual)', () => {
  it('las flechas mueven el foco sin activar, dan la vuelta y saltean las deshabilitadas', async () => {
    const { root } = await render([{ label: 'Uno' }, { label: 'Dos', disabled: true }, { label: 'Tres' }]);
    tabs(root)[0]?.focus();

    const right = key('ArrowRight');
    expect(document.activeElement).toBe(tabs(root)[2]);
    key('ArrowRight');
    expect(document.activeElement).toBe(tabs(root)[0]);
    key('ArrowLeft');
    expect(document.activeElement).toBe(tabs(root)[2]);

    expect(right.defaultPrevented).toBe(true);
    expect(selected(root)).toBe('1 Uno');
  });

  it('Inicio y Fin van a la primera y la última habilitadas', async () => {
    const { root } = await render([
      { label: 'Uno', disabled: true },
      { label: 'Dos' },
      { label: 'Tres' },
      { label: 'Cuatro', disabled: true },
    ]);
    tabs(root)[1]?.focus();

    key('End');
    expect(document.activeElement).toBe(tabs(root)[2]);
    key('Home');
    expect(document.activeElement).toBe(tabs(root)[1]);
  });

  it('Enter o Espacio (click con detail 0) activan la pestaña enfocada y muestran su panel', async () => {
    const { fixture, root } = await render();
    tabs(root)[0]?.focus();
    key('ArrowRight');

    (document.activeElement as HTMLElement).dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 }));
    await fixture.whenStable();

    expect(selected(root)).toBe('2 Dos');
    expect(tabs(root).map((tab) => tab.tabIndex)).toEqual([-1, 0, -1]);
    expect(visiblePanel(root)?.querySelector('input')?.dataset['tab']).toBe('Dos');
  });

  it('con un modificador, las flechas no son de la lista (Alt+← es «Volver»)', async () => {
    const { root } = await render();
    tabs(root)[0]?.focus();

    const back = key('ArrowLeft', { altKey: true });
    const ctrlHome = key('Home', { ctrlKey: true });

    expect(document.activeElement).toBe(tabs(root)[0]);
    expect(back.defaultPrevented || ctrlHome.defaultPrevented).toBe(false);
  });

  it('una deshabilitada no se activa con el clic', async () => {
    const { fixture, root } = await render([{ label: 'Uno' }, { label: 'Dos', disabled: true }]);

    tabs(root)[1]?.click();
    await fixture.whenStable();

    expect(selected(root)).toBe('1 Uno');
  });
});

describe('dbm-tabs: API para el puente de atajos', () => {
  it('activateNumber activa la pestaña N y le deja el foco', async () => {
    const { fixture, root } = await render();

    expect(fixture.componentInstance.tabs().activateNumber(3)).toBe(true);
    await fixture.whenStable();

    expect(selected(root)).toBe('3 Tres');
    expect(document.activeElement).toBe(tabs(root)[2]);
  });

  it('activateNumber no activa una deshabilitada, una que no existe ni la 10', async () => {
    const { fixture, root } = await render([
      ...labels(NUMBERED_TABS),
      { label: 'Dis', disabled: true },
      { label: 'P11' },
    ]);
    fixture.componentInstance.items.update((items) =>
      items.map((item, i) => (i === 1 ? { ...item, disabled: true } : item)),
    );
    await fixture.whenStable();
    const api = fixture.componentInstance.tabs();

    expect([api.activateNumber(2), api.activateNumber(0), api.activateNumber(10), api.activateNumber(1.5)]).toEqual([
      false,
      false,
      false,
      false,
    ]);
    expect(selected(root)).toBe('1 P1');
  });

  it('activateNext y activatePrevious dan la vuelta, saltean deshabilitadas y dejan el foco', async () => {
    const { fixture, root } = await render([{ label: 'Uno' }, { label: 'Dos', disabled: true }, { label: 'Tres' }]);
    const api = fixture.componentInstance.tabs();

    api.activateNext();
    await fixture.whenStable();
    expect(selected(root)).toBe('3 Tres');
    expect(document.activeElement).toBe(tabs(root)[2]);

    api.activateNext();
    await fixture.whenStable();
    expect(selected(root)).toBe('1 Uno');

    api.activatePrevious();
    await fixture.whenStable();
    expect(selected(root)).toBe('3 Tres');
  });

  it('containsFocus dice si el foco está en la lista o en un panel', async () => {
    const { fixture, root } = await render();
    const api = fixture.componentInstance.tabs();
    const outside = document.body.appendChild(document.createElement('button'));

    outside.focus();
    expect(api.containsFocus()).toBe(false);
    visiblePanel(root)?.querySelector('input')?.focus();
    expect(api.containsFocus()).toBe(true);
    tabs(root)[1]?.focus();
    expect(api.containsFocus()).toBe(true);
  });

  it('sin ninguna habilitada: ninguna activa, la primera alcanzable con Tab y nada que activar', async () => {
    const { fixture, root } = await render([
      { label: 'Uno', disabled: true },
      { label: 'Dos', disabled: true },
    ]);
    const api = fixture.componentInstance.tabs();

    expect(selected(root)).toBeUndefined();
    expect(visiblePanel(root)).toBeUndefined();
    expect(tabs(root).map((tab) => tab.tabIndex)).toEqual([0, -1]);
    expect([api.activateNext(), api.activatePrevious(), api.activateNumber(1)]).toEqual([false, false, false]);
    tabs(root)[0]?.focus();
    key('ArrowRight');
    expect(document.activeElement).toBe(tabs(root)[0]);
  });
});

describe('dbm-tabs: estado y pestañas en vivo', () => {
  it('cambiar de pestaña conserva lo tipeado: los paneles no se destruyen', async () => {
    const { fixture, root } = await render();
    const input = visiblePanel(root)?.querySelector('input');
    if (input == null) {
      throw new Error('el panel no tiene su campo');
    }
    input.value = 'lo que tipeé';
    const api = fixture.componentInstance.tabs();

    api.activateNumber(2);
    await fixture.whenStable();
    expect(input.isConnected).toBe(true);
    api.activateNumber(1);
    await fixture.whenStable();

    expect(visiblePanel(root)?.querySelector('input')).toBe(input);
    expect(input.value).toBe('lo que tipeé');
  });

  it('una pestaña nueva antes de la activa no cambia cuál está activa', async () => {
    const { fixture, root } = await render();
    fixture.componentInstance.tabs().activateNumber(2);
    fixture.componentInstance.items.update((items) => [{ label: 'Cero' }, ...items]);
    await fixture.whenStable();

    expect(selected(root)).toBe('3 Dos');
    expect(tabs(root)).toHaveLength(4);
  });

  it('si la activa se deshabilita, pasa a la primera habilitada y no vuelve sola', async () => {
    const { fixture, root } = await render();
    const host = fixture.componentInstance;
    host.tabs().activateNumber(3);
    host.items.set([{ label: 'Uno' }, { label: 'Dos' }, { label: 'Tres', disabled: true }]);
    await fixture.whenStable();
    expect(selected(root)).toBe('1 Uno');

    host.items.set([{ label: 'Uno' }, { label: 'Dos' }, { label: 'Tres' }]);
    await fixture.whenStable();
    expect(selected(root)).toBe('1 Uno');
  });

  it('si se quita la activa con el foco adentro, activa otra y el foco queda en la lista', async () => {
    const { fixture, root } = await render();
    const host = fixture.componentInstance;
    host.tabs().activateNumber(2);
    await fixture.whenStable();

    host.items.set([{ label: 'Uno' }, { label: 'Tres' }]);
    await fixture.whenStable();

    expect(selected(root)).toBe('1 Uno');
    expect(document.activeElement).toBe(root.querySelector('[role="tablist"]'));
    key('ArrowRight');
    expect(document.activeElement).toBe(tabs(root)[1]);
  });
});

describe('dbm-tabs: axe-core', () => {
  it.each<[string, readonly Item[]]>([
    ['tres habilitadas', [{ label: 'Uno' }, { label: 'Dos' }, { label: 'Tres' }]],
    ['con deshabilitadas', [{ label: 'Uno', disabled: true }, { label: 'Dos' }]],
    ['más de nueve', labels(NUMBERED_TABS + 3)],
    ['ninguna habilitada', [{ label: 'Uno', disabled: true }]],
    ['etiquetas largas', [{ label: 'Configuración avanzada de la conexión de origen'.repeat(3) }, { label: 'Dos' }]],
  ])('sin violaciones: %s', async (_name, items) => {
    const { root } = await render(items);

    const result = await axe.run(root);

    expect(result.violations.map((violation) => violation.id)).toEqual([]);
  });
});
