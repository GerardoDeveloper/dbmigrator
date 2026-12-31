// 010 T017 (a), FR-012: pruebas de unidad del servicio de atajos (registro, ámbitos y despacho), escritas antes del
// servicio (T018). Cubren: preventDefault solo en lo capturado, AltGr que nunca dispara, isComposing y el modal abierto
// que frenan los atajos de la página pero no los del ámbito global (la parada de emergencia, H-06), y la baja del
// registro cuando se destruye quien lo hizo.
import { DestroyRef, EnvironmentInjector, createEnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Shortcut } from './key-combo';
import { KeyboardShortcuts, SHORTCUT_CATALOG } from './keyboard-shortcuts';
import { SHORTCUTS } from './shortcuts';

// Atajo global de prueba, con la tecla por defecto de la parada de emergencia de 009 T011.
const GLOBAL_STOP: Shortcut = {
  id: 'testStop',
  combo: { code: 'F12', ctrl: true, alt: false, shift: true },
  scope: 'global',
  descriptionKey: 'keyboard.shortcuts.help',
};

/** Dueño de un registro que la prueba puede destruir. */
interface Owner {
  readonly ref: DestroyRef;
  readonly destroy: () => void;
}

/**
 * Crea un inyector hijo cuyo `DestroyRef` hace de dueño del registro.
 *
 * @returns El `DestroyRef` y la función que destruye el inyector.
 */
function owner(): Owner {
  const injector = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
  return {
    ref: injector.get(DestroyRef),
    destroy: () => {
      injector.destroy();
    },
  };
}

/**
 * Despacha un keydown desde un elemento, como lo haría el navegador.
 *
 * @param code - `KeyboardEvent.code`.
 * @param init - Modificadores y demás campos.
 * @param target - Desde dónde sale el evento; por defecto `document.body`.
 * @returns El evento despachado, para mirar `defaultPrevented`.
 */
function press(code: string, init: KeyboardEventInit = {}, target: Element = document.body): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}

/**
 * Arranca el servicio con el catálogo real más el atajo global de prueba.
 *
 * @returns El servicio.
 */
function service(): KeyboardShortcuts {
  TestBed.configureTestingModule({ providers: [{ provide: SHORTCUT_CATALOG, useValue: [...SHORTCUTS, GLOBAL_STOP] }] });
  return TestBed.inject(KeyboardShortcuts);
}

afterEach(() => {
  document.body.replaceChildren();
});

describe('KeyboardShortcuts: despacho (FR-012)', () => {
  it('un atajo registrado corre su manejador y hace preventDefault', () => {
    const handler = vi.fn(() => true);
    service().register('search', handler, { owner: owner().ref, element: document.body });

    const event = press('KeyK', { ctrlKey: true });

    expect(handler).toHaveBeenCalledTimes(1);
    expect(event.defaultPrevented).toBe(true);
  });

  it('un atajo del catálogo sin manejador no se come la tecla', () => {
    service();

    expect(press('KeyK', { ctrlKey: true }).defaultPrevented).toBe(false);
  });

  it('si el manejador dice que no actuó, la tecla sigue su curso', () => {
    service().register('goToTab3', () => false, { owner: owner().ref, element: document.body });

    expect(press('Digit3', { ctrlKey: true }).defaultPrevented).toBe(false);
  });

  it('una tecla que no es atajo no se toca, ni Ctrl+C/V/X/Z/Y/A', () => {
    const handler = vi.fn(() => true);
    const shortcuts = service();
    for (const { id } of SHORTCUTS) {
      shortcuts.register(id, handler, { owner: owner().ref, element: document.body });
    }

    const events = ['KeyC', 'KeyV', 'KeyX', 'KeyZ', 'KeyY', 'KeyA'].map((code) => press(code, { ctrlKey: true }));
    events.push(press('KeyK'), press('Digit1'));

    expect(handler).not.toHaveBeenCalled();
    expect(events.filter((event) => event.defaultPrevented)).toEqual([]);
  });

  it('AltGr+2 en un campo de texto (Windows: Ctrl+Alt; Linux: AltGraph) no cambia de pestaña', () => {
    const handler = vi.fn(() => true);
    service().register('goToTab2', handler, { owner: owner().ref, element: document.body });
    const input = document.body.appendChild(document.createElement('input'));

    const windows = press('Digit2', { ctrlKey: true, altKey: true, key: '@' }, input);
    const linux = press('Digit2', { modifierAltGraph: true, key: '@' }, input);

    expect(handler).not.toHaveBeenCalled();
    expect(windows.defaultPrevented || linux.defaultPrevented).toBe(false);
  });

  it('con el foco en un campo, Ctrl+dígito sigue valiendo', () => {
    const handler = vi.fn(() => true);
    service().register('goToTab2', handler, { owner: owner().ref, element: document.body });
    const input = document.body.appendChild(document.createElement('input'));

    expect(press('Digit2', { ctrlKey: true }, input).defaultPrevented).toBe(true);
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('el último registro gana y, al darse de baja, vuelve el anterior', () => {
    const first = vi.fn(() => true);
    const second = vi.fn(() => true);
    const shortcuts = service();
    shortcuts.register('next', first, { owner: owner().ref, element: document.body });
    const unregister = shortcuts.register('next', second, { owner: owner().ref, element: document.body });

    press('Enter', { ctrlKey: true });
    unregister();
    press('Enter', { ctrlKey: true });

    expect(second).toHaveBeenCalledTimes(1);
    expect(first).toHaveBeenCalledTimes(1);
  });

  it('registrar un id que no está en el catálogo es un error de programación', () => {
    expect(() => service().register('noExiste', () => true, { owner: owner().ref, element: document.body })).toThrow(
      RangeError,
    );
  });
});

describe('KeyboardShortcuts: ámbitos (FR-012, H-06)', () => {
  it('ningún atajo de la página actúa durante la composición IME', () => {
    const handler = vi.fn(() => true);
    const shortcuts = service();
    for (const { id } of SHORTCUTS) {
      shortcuts.register(id, handler, { owner: owner().ref, element: document.body });
    }

    const prevented = SHORTCUTS.map(({ combo }) =>
      press(combo.code, { ctrlKey: combo.ctrl, altKey: combo.alt, shiftKey: combo.shift, isComposing: true }),
    ).filter((event) => event.defaultPrevented);

    expect(handler).not.toHaveBeenCalled();
    expect(prevented).toEqual([]);
  });

  it('el atajo global sí actúa durante la composición IME', () => {
    const handler = vi.fn(() => true);
    service().register('testStop', handler, { owner: owner().ref, element: document.body });

    expect(press('F12', { ctrlKey: true, shiftKey: true, isComposing: true }).defaultPrevented).toBe(true);
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('con un modal abierto, los de la página no actúan y el global sí', () => {
    const page = vi.fn(() => true);
    const stop = vi.fn(() => true);
    const shortcuts = service();
    shortcuts.register('goToTab2', page, { owner: owner().ref, element: document.body });
    shortcuts.register('search', page, { owner: owner().ref, element: document.body });
    shortcuts.register('testStop', stop, { owner: owner().ref, element: document.body });
    const dialog = document.body.appendChild(document.createElement('div'));
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');

    const tab = press('Digit2', { ctrlKey: true }, dialog);
    const search = press('KeyK', { ctrlKey: true }, dialog);
    const global = press('F12', { ctrlKey: true, shiftKey: true }, dialog);

    expect(page).not.toHaveBeenCalled();
    expect(tab.defaultPrevented || search.defaultPrevented).toBe(false);
    expect(stop).toHaveBeenCalledTimes(1);
    expect(global.defaultPrevented).toBe(true);
  });

  it('al cerrarse el modal, los de la página vuelven a actuar', () => {
    const page = vi.fn(() => true);
    service().register('search', page, { owner: owner().ref, element: document.body });
    const dialog = document.body.appendChild(document.createElement('div'));
    dialog.setAttribute('aria-modal', 'true');
    press('KeyK', { ctrlKey: true });

    dialog.remove();
    press('KeyK', { ctrlKey: true });

    expect(page).toHaveBeenCalledTimes(1);
  });
});

describe('KeyboardShortcuts: atajos del propio diálogo y tecla mantenida (FR-012)', () => {
  it('con modal, actúa el registrado dentro del de más arriba con ese modal; al cerrarlo vuelve el de la página', () => {
    const shortcuts = service();
    const page = vi.fn(() => true);
    const main = document.body.appendChild(document.createElement('main'));
    shortcuts.register('next', page, { owner: owner().ref, element: main });
    const [lower, upper] = [document.createElement('div'), document.createElement('div')];
    for (const dialog of [lower, upper]) {
      dialog.setAttribute('aria-modal', 'true');
      document.body.append(dialog);
    }
    const inLower = vi.fn(() => true);
    const inUpper = vi.fn((modal: Element | null) => modal === upper);
    const dialogs = [owner(), owner()] as const;
    shortcuts.register('next', inUpper, { owner: dialogs[0].ref, element: upper });
    shortcuts.register('next', inLower, { owner: dialogs[1].ref, element: lower });

    const event = press('Enter', { ctrlKey: true });
    // Cerrar un diálogo lo quita del DOM y destruye a quien registró.
    for (const [i, dialog] of [upper, lower].entries()) {
      dialog.remove();
      dialogs[i]?.destroy();
    }
    press('Enter', { ctrlKey: true });

    expect(event.defaultPrevented).toBe(true);
    expect([inUpper.mock.calls.length, inLower.mock.calls.length, page.mock.calls.length]).toEqual([1, 0, 1]);
  });

  it('Ctrl+Enter mantenido (repeat) no repite «Siguiente» pero se captura; Ctrl+Tab mantenido sí repite', () => {
    const shortcuts = service();
    const next = vi.fn(() => true);
    const nextTab = vi.fn(() => true);
    shortcuts.register('next', next, { owner: owner().ref, element: document.body });
    shortcuts.register('nextTab', nextTab, { owner: owner().ref, element: document.body });

    press('Enter', { ctrlKey: true });
    const held = press('Enter', { ctrlKey: true, repeat: true });
    press('Tab', { ctrlKey: true });
    press('Tab', { ctrlKey: true, repeat: true });

    expect(next).toHaveBeenCalledTimes(1);
    expect(held.defaultPrevented).toBe(true);
    expect(nextTab).toHaveBeenCalledTimes(2);
  });

  it('una tecla repetida sin manejador no se captura', () => {
    service();

    expect(press('Enter', { ctrlKey: true, repeat: true }).defaultPrevented).toBe(false);
  });
});

describe('KeyboardShortcuts: baja del registro', () => {
  it('al destruirse el dueño, su manejador deja de correr y la tecla no se captura', () => {
    const handler = vi.fn(() => true);
    const shortcuts = service();
    const registrant = owner();
    shortcuts.register('settings', handler, { owner: registrant.ref, element: document.body });

    registrant.destroy();
    const event = press('Comma', { ctrlKey: true });

    expect(handler).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  });

  it('darse de baja dos veces no quita el registro de otro', () => {
    const mine = vi.fn(() => true);
    const other = vi.fn(() => true);
    const shortcuts = service();
    shortcuts.register('help', other, { owner: owner().ref, element: document.body });
    const registrant = owner();
    const unregister = shortcuts.register('help', mine, { owner: registrant.ref, element: document.body });

    unregister();
    unregister();
    registrant.destroy();
    press('F1');

    expect(other).toHaveBeenCalledTimes(1);
    expect(mine).not.toHaveBeenCalled();
  });

  it('al destruirse el servicio deja de escuchar el teclado', () => {
    const handler = vi.fn(() => true);
    service().register('help', handler, { owner: owner().ref, element: document.body });

    TestBed.resetTestingModule();
    press('F1');

    expect(handler).not.toHaveBeenCalled();
  });
});
