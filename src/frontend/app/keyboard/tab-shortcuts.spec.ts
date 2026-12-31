// 010 T019, FR-013 y NC-010.6: el puente entre dbm-tabs y el servicio de atajos. Ctrl+N y Ctrl+Tab actúan sobre el
// grupo que tiene el foco, si no sobre el principal; con dos principales, sobre ninguno; AltGr y el modal no disparan.
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { afterEach, describe, expect, it } from 'vitest';

import { Tab } from '../../shared-ui/organisms/tabs/tab';
import { Tabs } from '../../shared-ui/organisms/tabs/tabs';
import { TAB_KEY_SHORTCUTS, TabShortcuts } from './tab-shortcuts';

// Dos grupos conectados, como una página con pestañas de Resultados y de DDL; el segundo puede ir dentro del primero.
@Component({
  selector: 'dbm-tab-shortcuts-host',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Tabs, Tab, TabShortcuts],
  template: `
    <input data-testid="outside" />
    @if (showFirst()) {
      <dbm-tabs dbmTabShortcuts label="Primero" data-group="a" [primary]="primaryA()" [keyShortcuts]="keys">
        <ng-template dbmTab label="A1"><input data-testid="a1" /></ng-template>
        <ng-template dbmTab label="A2" [disabled]="disabledA2()">A2</ng-template>
        <ng-template dbmTab label="A3">
          @if (nested()) {
            <dbm-tabs dbmTabShortcuts label="Anidado" data-group="n">
              <ng-template dbmTab label="N1"><input data-testid="n1" /></ng-template>
              <ng-template dbmTab label="N2">N2</ng-template>
            </dbm-tabs>
          }
        </ng-template>
      </dbm-tabs>
    }
    <dbm-tabs dbmTabShortcuts label="Segundo" data-group="b" [primary]="primaryB()">
      <ng-template dbmTab label="B1"><input data-testid="b1" /></ng-template>
      <ng-template dbmTab label="B2">B2</ng-template>
    </dbm-tabs>
    <dbm-tabs label="Suelto" data-group="c">
      <ng-template dbmTab label="C1"><input data-testid="c1" /></ng-template>
      <ng-template dbmTab label="C2">C2</ng-template>
    </dbm-tabs>
  `,
})
class Host {
  readonly showFirst = signal(true);
  readonly primaryA = signal(true);
  readonly primaryB = signal(false);
  readonly disabledA2 = signal(false);
  readonly nested = signal(false);
  readonly keys = TAB_KEY_SHORTCUTS;
}

interface Rendered {
  readonly fixture: ComponentFixture<Host>;
  readonly root: HTMLElement;
}

/**
 * Dibuja el anfitrión en el documento.
 *
 * @returns El fixture y su elemento.
 */
async function render(): Promise<Rendered> {
  const fixture = TestBed.createComponent(Host);
  const root = fixture.nativeElement as HTMLElement;
  document.body.append(root);
  await fixture.whenStable();
  return { fixture, root };
}

/**
 * Manda un keydown desde el elemento enfocado y deja que la vista se actualice.
 *
 * @param fixture - Fixture del anfitrión.
 * @param code - `KeyboardEvent.code`.
 * @param init - Modificadores.
 * @returns El evento, para mirar `defaultPrevented`.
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

describe('puente de atajos de pestañas (NC-010.6)', () => {
  it('Ctrl+N actúa sobre el grupo que tiene el foco y deja el foco en la pestaña', async () => {
    const { fixture, root } = await render();
    focus(root, 'b1');

    const event = await press(fixture, 'Digit2', { ctrlKey: true });

    expect(event.defaultPrevented).toBe(true);
    expect(selectedIn(root, 'b')).toBe('2 B2');
    expect(selectedIn(root, 'a')).toBe('1 A1');
    expect(document.activeElement?.textContent.trim()).toBe('2 B2');
  });

  it('sin foco en ningún grupo, actúa el principal', async () => {
    const { fixture, root } = await render();
    focus(root, 'outside');

    await press(fixture, 'Digit3', { ctrlKey: true });

    expect(selectedIn(root, 'a')).toBe('3 A3');
    expect(selectedIn(root, 'b')).toBe('1 B1');
  });

  it('con dos principales no actúa ninguno y la tecla sigue su curso', async () => {
    const { fixture, root } = await render();
    fixture.componentInstance.primaryB.set(true);
    await fixture.whenStable();
    focus(root, 'outside');

    const event = await press(fixture, 'Digit2', { ctrlKey: true });

    expect(event.defaultPrevented).toBe(false);
    expect([selectedIn(root, 'a'), selectedIn(root, 'b')]).toEqual(['1 A1', '1 B1']);
  });

  it('sin principal y sin foco en un grupo, la tecla sigue su curso', async () => {
    const { fixture, root } = await render();
    fixture.componentInstance.primaryA.set(false);
    await fixture.whenStable();
    focus(root, 'outside');

    expect((await press(fixture, 'Digit2', { ctrlKey: true })).defaultPrevented).toBe(false);
  });

  it('un grupo sin la directiva no responde aunque tenga el foco: actúa el principal', async () => {
    const { fixture, root } = await render();
    focus(root, 'c1');

    await press(fixture, 'Digit2', { ctrlKey: true });

    expect(selectedIn(root, 'c')).toBe('1 C1');
    expect(selectedIn(root, 'a')).toBe('2 A2');
  });

  it('una pestaña deshabilitada o que no existe no se activa y no se come la tecla', async () => {
    const { fixture, root } = await render();
    fixture.componentInstance.disabledA2.set(true);
    await fixture.whenStable();
    focus(root, 'a1');

    const disabled = await press(fixture, 'Digit2', { ctrlKey: true });
    const missing = await press(fixture, 'Digit7', { ctrlKey: true });

    expect([disabled.defaultPrevented, missing.defaultPrevented]).toEqual([false, false]);
    expect(selectedIn(root, 'a')).toBe('1 A1');
  });

  it('Ctrl+Tab y Ctrl+Shift+Tab van a la siguiente y a la anterior del grupo', async () => {
    const { fixture, root } = await render();
    focus(root, 'b1');

    expect((await press(fixture, 'Tab', { ctrlKey: true })).defaultPrevented).toBe(true);
    expect(selectedIn(root, 'b')).toBe('2 B2');
    await press(fixture, 'Tab', { ctrlKey: true });
    expect(selectedIn(root, 'b')).toBe('1 B1');
    await press(fixture, 'Tab', { ctrlKey: true, shiftKey: true });
    expect(selectedIn(root, 'b')).toBe('2 B2');
  });

  it('AltGr+2 en un campo de texto no cambia de pestaña', async () => {
    const { fixture, root } = await render();
    focus(root, 'a1');

    const windows = await press(fixture, 'Digit2', { ctrlKey: true, altKey: true, key: '@' });
    const linux = await press(fixture, 'Digit2', { modifierAltGraph: true, key: '@' });

    expect([windows.defaultPrevented, linux.defaultPrevented]).toEqual([false, false]);
    expect(selectedIn(root, 'a')).toBe('1 A1');
  });

  it('con un modal abierto, Ctrl+N no actúa sobre la página', async () => {
    const { fixture, root } = await render();
    const dialog = document.body.appendChild(document.createElement('div'));
    dialog.setAttribute('aria-modal', 'true');
    focus(root, 'a1');

    expect((await press(fixture, 'Digit2', { ctrlKey: true })).defaultPrevented).toBe(false);
    expect(selectedIn(root, 'a')).toBe('1 A1');
  });

  it('con grupos anidados actúa el más interno que tiene el foco', async () => {
    const { fixture, root } = await render();
    fixture.componentInstance.nested.set(true);
    await fixture.whenStable();
    focus(root, 'outside');
    await press(fixture, 'Digit3', { ctrlKey: true });
    focus(root, 'n1');

    await press(fixture, 'Digit2', { ctrlKey: true });

    expect(selectedIn(root, 'n')).toBe('2 N2');
    expect(selectedIn(root, 'a')).toBe('3 A3');
  });

  it('un grupo que se destruye deja de recibir atajos', async () => {
    const { fixture, root } = await render();
    fixture.componentInstance.showFirst.set(false);
    fixture.componentInstance.primaryB.set(true);
    await fixture.whenStable();
    focus(root, 'outside');

    await press(fixture, 'Digit2', { ctrlKey: true });

    expect(selectedIn(root, 'b')).toBe('2 B2');
  });

  it('las pestañas numeradas declaran su atajo del catálogo en aria-keyshortcuts', async () => {
    const { root } = await render();
    const first = root.querySelectorAll('[data-group="a"] > [role="tablist"] [role="tab"]');

    expect(TAB_KEY_SHORTCUTS).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `Control+${String(n)}`));
    expect([...first].map((tab) => tab.getAttribute('aria-keyshortcuts'))).toEqual([
      'Control+1',
      'Control+2',
      'Control+3',
    ]);
  });
});
