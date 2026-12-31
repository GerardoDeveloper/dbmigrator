// Pruebas adversariales del puente de atajos de pestañas (010 T019, FR-012, FR-013, NC-010.6): grupo dentro de un
// diálogo modal, foco en un grupo con todo deshabilitado, foco en un panel, grupos anidados y destrucción del grupo con el
// foco adentro.
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { afterEach, describe, expect, it } from 'vitest';

import { Tab } from '../../shared-ui/organisms/tabs/tab';
import { Tabs } from '../../shared-ui/organisms/tabs/tabs';
import { TAB_KEY_SHORTCUTS, TabShortcuts } from './tab-shortcuts';

// Página con un grupo principal y un diálogo modal (como lo marca CDK Dialog) que tiene su propio grupo de pestañas,
// por ejemplo la pantalla de conexión de 003 abierta en un diálogo. El grupo «z» tiene todo deshabilitado.
@Component({
  selector: 'dbm-tab-shortcuts-adv-host',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Tabs, Tab, TabShortcuts],
  template: `
    <input data-testid="outside" />
    @if (showMain()) {
      <dbm-tabs dbmTabShortcuts primary label="Principal" data-group="a" [keyShortcuts]="keys">
        <ng-template dbmTab label="A1"><input data-testid="a1" /></ng-template>
        <ng-template dbmTab label="A2"><input data-testid="a2" /></ng-template>
        <ng-template dbmTab label="A3">A3</ng-template>
      </dbm-tabs>
    }
    <dbm-tabs dbmTabShortcuts label="Todo deshabilitado" data-group="z">
      <ng-template dbmTab label="Z1" disabled>Z1</ng-template>
      <ng-template dbmTab label="Z2" disabled>Z2</ng-template>
    </dbm-tabs>
    @if (modal()) {
      <div role="dialog" aria-modal="true" aria-label="Conexión">
        <dbm-tabs dbmTabShortcuts label="Del diálogo" data-group="d" [keyShortcuts]="keys">
          <ng-template dbmTab label="D1"><input data-testid="d1" /></ng-template>
          <ng-template dbmTab label="D2">D2</ng-template>
        </dbm-tabs>
      </div>
    }
  `,
})
class Host {
  readonly showMain = signal(true);
  readonly modal = signal(false);
  readonly keys = TAB_KEY_SHORTCUTS;
}

/**
 * Dibuja el anfitrión en el documento.
 *
 * @returns El fixture y su elemento.
 */
async function render(): Promise<{ fixture: ComponentFixture<Host>; root: HTMLElement }> {
  const fixture = TestBed.createComponent(Host);
  const root = fixture.nativeElement as HTMLElement;
  document.body.append(root);
  await fixture.whenStable();
  return { fixture, root };
}

/**
 * Manda un keydown desde el elemento enfocado.
 *
 * @param fixture - Fixture.
 * @param code - `KeyboardEvent.code`.
 * @param init - Modificadores.
 * @returns El evento.
 */
async function press(fixture: ComponentFixture<Host>, code: string, init: KeyboardEventInit): Promise<KeyboardEvent> {
  const event = new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true, ...init });
  (document.activeElement ?? document.body).dispatchEvent(event);
  await fixture.whenStable();
  return event;
}

const selectedIn = (root: HTMLElement, group: string): string | undefined =>
  root.querySelector(`[data-group="${group}"] > [role="tablist"] [aria-selected="true"]`)?.textContent.trim();
const focus = (root: HTMLElement, testId: string): void => {
  root.querySelector<HTMLElement>(`[data-testid="${testId}"]`)?.focus();
};

afterEach(() => {
  document.body.replaceChildren();
});

describe('puente de atajos de pestañas adversarial', () => {
  it('Ctrl+N dentro del grupo de un diálogo modal actúa sobre ese grupo (atajo del propio diálogo)', async () => {
    // FR-012: «Con un modal abierto solo valen los atajos del propio diálogo»; FR-013: todo grupo de pestañas usa
    // dbm-tabs con Ctrl+N. El grupo vive dentro del diálogo y el foco también.
    const { fixture, root } = await render();
    fixture.componentInstance.modal.set(true);
    await fixture.whenStable();
    focus(root, 'd1');

    const event = await press(fixture, 'Digit2', { ctrlKey: true });

    expect(selectedIn(root, 'd')).toBe('2 D2');
    expect(event.defaultPrevented).toBe(true);
    expect(selectedIn(root, 'a')).toBe('1 A1');
  });

  it('con el modal abierto y el foco en el diálogo, Ctrl+N no toca el grupo principal de la página', async () => {
    const { fixture, root } = await render();
    fixture.componentInstance.modal.set(true);
    await fixture.whenStable();
    focus(root, 'd1');

    await press(fixture, 'Digit3', { ctrlKey: true });
    await press(fixture, 'Tab', { ctrlKey: true });

    expect(selectedIn(root, 'a')).toBe('1 A1');
  });

  it('foco en un grupo con todo deshabilitado: Ctrl+N no se come la tecla ni cae en el principal', async () => {
    const { fixture, root } = await render();
    root.querySelector<HTMLElement>('[data-group="z"] [role="tab"]')?.focus();

    const number = await press(fixture, 'Digit2', { ctrlKey: true });
    const next = await press(fixture, 'Tab', { ctrlKey: true });

    expect([number.defaultPrevented, next.defaultPrevented]).toEqual([false, false]);
    expect(selectedIn(root, 'a')).toBe('1 A1');
  });

  it('Ctrl+N con el foco en un campo del panel activa la pestaña y lleva el foco a ella', async () => {
    const { fixture, root } = await render();
    focus(root, 'a1');

    await press(fixture, 'Digit2', { ctrlKey: true });

    expect(selectedIn(root, 'a')).toBe('2 A2');
    expect(document.activeElement?.getAttribute('role')).toBe('tab');
    expect(document.activeElement?.textContent.trim()).toBe('2 A2');
  });

  it('destruir el grupo principal con el foco adentro: Ctrl+N no actúa sobre nadie ni lanza', async () => {
    const { fixture, root } = await render();
    focus(root, 'a1');
    fixture.componentInstance.showMain.set(false);
    await fixture.whenStable();

    const event = await press(fixture, 'Digit1', { ctrlKey: true });

    expect(event.defaultPrevented).toBe(false);
    expect(selectedIn(root, 'z')).toBeUndefined();
  });

  it('Ctrl+Tab mantenido (event.repeat) recorre y da la vuelta sin saltar pestañas', async () => {
    const { fixture, root } = await render();
    focus(root, 'outside');

    const seen: (string | undefined)[] = [];
    for (let i = 0; i < 4; i += 1) {
      await press(fixture, 'Tab', { ctrlKey: true, repeat: i > 0 });
      seen.push(selectedIn(root, 'a'));
    }

    expect(seen).toEqual(['2 A2', '3 A3', '1 A1', '2 A2']);
  });
});
