// 010 T018, FR-012: el servicio de atajos con diálogos reales del CDK y de Material, sin divs armados a mano. En
// @angular/cdk y @angular/material 22 `ariaModal` vale `false` por defecto, así que el detector de modal tiene que ver el
// contenedor del diálogo y no solo `aria-modal`. Cubren: diálogo abierto que enmudece los atajos de la página, el atajo
// del propio diálogo que actúa, dos diálogos (manda el de arriba), la vuelta al cerrar y un menú abierto dentro del
// diálogo que no confunde al detector.
import { Dialog } from '@angular/cdk/dialog';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  InjectionToken,
  Injector,
  inject,
  viewChild,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { MatDialog } from '@angular/material/dialog';
import { MatMenuModule, MatMenuTrigger } from '@angular/material/menu';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { KeyboardShortcuts, type ShortcutHandler } from './keyboard-shortcuts';

// Manejador que registra el componente del diálogo; cada prueba pasa el suyo por el inyector del diálogo.
const DIALOG_HANDLER = new InjectionToken<ShortcutHandler>('DIALOG_HANDLER');

// Contenido de un diálogo: registra `Ctrl+K` con su propio elemento, como lo haría un diálogo de la app.
@Component({
  selector: 'dbm-shortcut-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatMenuModule],
  template: `
    <input aria-label="Campo" />
    <button type="button" [matMenuTriggerFor]="menu">Más</button>
    <mat-menu #menu="matMenu"><button mat-menu-item type="button">Opción</button></mat-menu>
  `,
})
class ShortcutDialog {
  /** El disparador del menú, para abrirlo desde la prueba. */
  readonly trigger = viewChild.required(MatMenuTrigger);

  constructor() {
    inject(KeyboardShortcuts).register('search', inject(DIALOG_HANDLER), {
      owner: inject(DestroyRef),
      element: inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
    });
  }
}

/**
 * Despacha `Ctrl+K` desde el elemento enfocado, como lo haría el navegador.
 *
 * @returns El evento, para mirar `defaultPrevented`.
 */
function pressSearch(): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { code: 'KeyK', ctrlKey: true, bubbles: true, cancelable: true });
  (document.activeElement ?? document.body).dispatchEvent(event);
  return event;
}

/** Arranca el servicio sin animaciones de Material (el cierre de MatDialog no espera una transición). */
function setUp(): void {
  TestBed.configureTestingModule({
    providers: [{ provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } }],
  });
}

/**
 * Registra `Ctrl+K` de la página sobre `document.body`, después de abrir los diálogos: así es el registro más reciente,
 * y si el detector no viera el diálogo, actuaría este y no el del diálogo.
 *
 * @param page - Manejador de la página.
 */
function registerPage(page: ShortcutHandler): void {
  TestBed.inject(KeyboardShortcuts).register('search', page, {
    owner: TestBed.inject(DestroyRef),
    element: document.body,
  });
}

/**
 * Inyector para un diálogo con su manejador de `Ctrl+K`.
 *
 * @param handler - Lo que hace `Ctrl+K` dentro del diálogo.
 * @returns El inyector que se le pasa a `open`.
 */
function withHandler(handler: ShortcutHandler): Injector {
  return Injector.create({
    providers: [{ provide: DIALOG_HANDLER, useValue: handler }],
    parent: TestBed.inject(Injector),
  });
}

/** Deja que terminen las tareas pendientes del CDK (cierre diferido de MatDialog, foco inicial). */
async function settle(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve));
}

afterEach(() => {
  TestBed.inject(Dialog).closeAll();
  TestBed.inject(MatDialog).closeAll();
  document.body.replaceChildren();
});

describe('KeyboardShortcuts con diálogos reales (FR-012)', () => {
  it('Dialog del CDK abierto: el Ctrl+K de la página queda mudo y actúa el del diálogo, con su contenedor', async () => {
    const page = vi.fn(() => true);
    setUp();
    const inDialog = vi.fn((modal: Element | null) => modal?.localName === 'cdk-dialog-container');
    TestBed.inject(Dialog).open(ShortcutDialog, { injector: withHandler(inDialog) });
    await settle();
    registerPage(page);

    const event = pressSearch();

    expect(document.querySelector('cdk-dialog-container')?.getAttribute('aria-modal')).toBe('false');
    expect([page.mock.calls.length, inDialog.mock.calls.length]).toEqual([0, 1]);
    expect(event.defaultPrevented).toBe(true);
  });

  it('MatDialog abierto: el Ctrl+K de la página queda mudo y actúa el del diálogo; al cerrar vuelve el de la página', async () => {
    const page = vi.fn(() => true);
    setUp();
    const inDialog = vi.fn((modal: Element | null) => modal?.localName === 'mat-dialog-container');
    const ref = TestBed.inject(MatDialog).open(ShortcutDialog, { injector: withHandler(inDialog) });
    await settle();
    registerPage(page);
    const container = document.querySelector('mat-dialog-container');

    pressSearch();
    ref.close();
    await settle();
    pressSearch();

    expect(document.querySelector('mat-dialog-container')).toBeNull();
    expect([page.mock.calls.length, inDialog.mock.calls.length]).toEqual([1, 1]);
    expect(inDialog).toHaveBeenCalledWith(container);
  });

  it('dos diálogos: manda el de arriba; al cerrarlo, el de abajo; al cerrar los dos, la página', async () => {
    const page = vi.fn(() => true);
    setUp();
    const calls: string[] = [];
    const lower = TestBed.inject(MatDialog).open(ShortcutDialog, {
      injector: withHandler(() => calls.push('abajo') > 0),
    });
    await settle();
    const upper = TestBed.inject(Dialog).open(ShortcutDialog, {
      injector: withHandler(() => calls.push('arriba') > 0),
    });
    await settle();
    registerPage(page);

    pressSearch();
    upper.close();
    await settle();
    pressSearch();
    lower.close();
    await settle();
    pressSearch();

    expect(calls).toEqual(['arriba', 'abajo']);
    expect(page).toHaveBeenCalledTimes(1);
  });

  it('un menú abierto dentro del diálogo no cuenta como modal: sigue actuando el del diálogo', async () => {
    const page = vi.fn(() => true);
    setUp();
    const inDialog = vi.fn((modal: Element | null) => modal?.localName === 'mat-dialog-container');
    const ref = TestBed.inject(MatDialog).open(ShortcutDialog, { injector: withHandler(inDialog) });
    await settle();
    ref.componentInstance.trigger().openMenu();
    await settle();
    registerPage(page);

    const event = pressSearch();

    expect(document.querySelector('[role="menu"]')).not.toBeNull();
    expect([page.mock.calls.length, inDialog.mock.calls.length]).toEqual([0, 1]);
    expect(inDialog).toHaveBeenCalledWith(document.querySelector('mat-dialog-container'));
    expect(event.defaultPrevented).toBe(true);
  });
});
