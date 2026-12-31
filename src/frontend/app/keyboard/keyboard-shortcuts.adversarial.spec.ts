// Pruebas adversariales del servicio de atajos (010 T018, FR-012, H-06): AltGr, IME, teclado numérico, manejadores que
// lanzan o se dan de baja durante el despacho, orden LIFO con dueños que mueren desordenados, dueños ya destruidos,
// modales ocultos, dos modales, el atajo del propio diálogo y el atajo global con modal y composición.
import { DestroyRef, EnvironmentInjector, createEnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Shortcut } from './key-combo';
import { KeyboardShortcuts, SHORTCUT_CATALOG } from './keyboard-shortcuts';
import { SHORTCUTS } from './shortcuts';

// Atajo global de prueba, con la tecla por defecto de la parada de emergencia (009 T011).
const GLOBAL_STOP: Shortcut = {
  id: 'testStop',
  combo: { code: 'F12', ctrl: true, alt: false, shift: true },
  scope: 'global',
  descriptionKey: 'keyboard.shortcuts.help',
};

interface Owner {
  readonly ref: DestroyRef;
  readonly destroy: () => void;
}

/**
 * Dueño destruible de un registro.
 *
 * @returns El `DestroyRef` y cómo destruirlo.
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
 * Despacha un keydown cancelable desde un elemento.
 *
 * @param code - `KeyboardEvent.code`.
 * @param init - Modificadores.
 * @param target - Origen; por defecto `document.body`.
 * @returns El evento.
 */
function press(code: string, init: KeyboardEventInit = {}, target: Element = document.body): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}

/**
 * El servicio con el catálogo real más el atajo global.
 *
 * @returns El servicio.
 */
function service(): KeyboardShortcuts {
  TestBed.configureTestingModule({ providers: [{ provide: SHORTCUT_CATALOG, useValue: [...SHORTCUTS, GLOBAL_STOP] }] });
  return TestBed.inject(KeyboardShortcuts);
}

/**
 * Agrega un diálogo modal al documento, con un campo adentro.
 *
 * @returns El diálogo y su campo.
 */
function openModal(): { dialog: HTMLElement; field: HTMLInputElement } {
  const dialog = document.body.appendChild(document.createElement('div'));
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  const field = dialog.appendChild(document.createElement('input'));
  return { dialog, field };
}

afterEach(() => {
  document.body.replaceChildren();
});

describe('KeyboardShortcuts adversarial: teclado y distribución (NC-010.5)', () => {
  it('AltGr en Windows (Ctrl+Alt, AltGraph) y en Linux (AltGraph solo o con Ctrl) nunca dispara Ctrl+2', () => {
    const handler = vi.fn(() => true);
    service().register('goToTab2', handler, { owner: owner().ref, element: document.body });

    const events = [
      press('Digit2', { ctrlKey: true, altKey: true, modifierAltGraph: true, key: '@' }),
      press('Digit2', { ctrlKey: true, altKey: true, key: '@' }),
      press('Digit2', { modifierAltGraph: true, key: '@' }),
      press('Digit2', { ctrlKey: true, modifierAltGraph: true, key: '@' }),
    ];

    expect(handler).not.toHaveBeenCalled();
    expect(events.map((event) => event.defaultPrevented)).toEqual([false, false, false, false]);
  });

  it('Meta, Shift o Alt de más no coinciden con Ctrl+K (combinación exacta)', () => {
    const handler = vi.fn(() => true);
    service().register('search', handler, { owner: owner().ref, element: document.body });

    press('KeyK', { ctrlKey: true, metaKey: true });
    press('KeyK', { ctrlKey: true, shiftKey: true });
    press('KeyK', { ctrlKey: true, altKey: true });
    press('KeyK', { metaKey: true });

    expect(handler).not.toHaveBeenCalled();
  });

  it('se reconoce por code: Ctrl+K con distribución que escribe otra letra igual dispara; Ctrl+Numpad1 no es Ctrl+1', () => {
    const search = vi.fn(() => true);
    const tab = vi.fn(() => true);
    const shortcuts = service();
    shortcuts.register('search', search, { owner: owner().ref, element: document.body });
    shortcuts.register('goToTab1', tab, { owner: owner().ref, element: document.body });

    press('KeyK', { ctrlKey: true, key: 'л' });
    const numpad = press('Numpad1', { ctrlKey: true, key: '1' });

    expect(search).toHaveBeenCalledTimes(1);
    expect(tab).not.toHaveBeenCalled();
    expect(numpad.defaultPrevented).toBe(false);
  });

  it('code vacío o desconocido (teclado virtual) no dispara nada ni lanza', () => {
    const handler = vi.fn(() => true);
    service().register('next', handler, { owner: owner().ref, element: document.body });

    expect(() => press('', { ctrlKey: true, key: 'Enter' })).not.toThrow();
    expect(() => press('Unidentified', { ctrlKey: true })).not.toThrow();
    expect(handler).not.toHaveBeenCalled();
  });

  it('durante isComposing ningún atajo de la página actúa, ni siquiera Ctrl+1; el global sí', () => {
    const page = vi.fn(() => true);
    const stop = vi.fn(() => true);
    const shortcuts = service();
    shortcuts.register('goToTab1', page, { owner: owner().ref, element: document.body });
    shortcuts.register('testStop', stop, { owner: owner().ref, element: document.body });

    const composing = press('Digit1', { ctrlKey: true, isComposing: true });
    const global = press('F12', { ctrlKey: true, shiftKey: true, isComposing: true });

    expect(page).not.toHaveBeenCalled();
    expect(composing.defaultPrevented).toBe(false);
    expect(stop).toHaveBeenCalledTimes(1);
    expect(global.defaultPrevented).toBe(true);
  });
});

describe('KeyboardShortcuts adversarial: despacho y propagación', () => {
  it('un campo que corta la propagación no le quita el atajo (escucha en captura)', () => {
    const handler = vi.fn(() => true);
    service().register('search', handler, { owner: owner().ref, element: document.body });
    const field = document.body.appendChild(document.createElement('input'));
    field.addEventListener('keydown', (event) => {
      event.stopPropagation();
    });

    const event = press('KeyK', { ctrlKey: true }, field);

    expect(handler).toHaveBeenCalledTimes(1);
    expect(event.defaultPrevented).toBe(true);
  });

  it('un manejador que lanza no deja al servicio roto para la siguiente tecla', () => {
    const shortcuts = service();
    const boom = vi.fn((): boolean => {
      throw new Error('falla del manejador');
    });
    const unregister = shortcuts.register('search', boom, { owner: owner().ref, element: document.body });
    // jsdom informa la excepción del listener por window 'error': la atrapamos para que no ensucie la corrida.
    const onError = (event: ErrorEvent): void => {
      event.preventDefault();
    };
    window.addEventListener('error', onError);
    press('KeyK', { ctrlKey: true });
    window.removeEventListener('error', onError);
    unregister();
    const ok = vi.fn(() => true);
    shortcuts.register('search', ok, { owner: owner().ref, element: document.body });

    expect(press('KeyK', { ctrlKey: true }).defaultPrevented).toBe(true);
    expect(ok).toHaveBeenCalledTimes(1);
  });

  it('un manejador que se da de baja durante el despacho igual cuenta y la siguiente tecla va al de abajo', () => {
    const shortcuts = service();
    const below = vi.fn(() => true);
    shortcuts.register('search', below, { owner: owner().ref, element: document.body });
    let unregister = (): void => undefined;
    const once = vi.fn(() => {
      unregister();
      return true;
    });
    unregister = shortcuts.register('search', once, { owner: owner().ref, element: document.body });

    const first = press('KeyK', { ctrlKey: true });
    press('KeyK', { ctrlKey: true });

    expect(first.defaultPrevented).toBe(true);
    expect(once).toHaveBeenCalledTimes(1);
    expect(below).toHaveBeenCalledTimes(1);
  });

  it('un alta durante el despacho no corre en esa misma tecla', () => {
    const shortcuts = service();
    const late = vi.fn(() => true);
    const ref = owner().ref;
    shortcuts.register(
      'search',
      () => {
        shortcuts.register('search', late, { owner: ref, element: document.body });
        return true;
      },
      { owner: ref, element: document.body },
    );

    press('KeyK', { ctrlKey: true });

    expect(late).not.toHaveBeenCalled();
  });

  it('LIFO con dueños que mueren desordenados: siempre actúa el más reciente vivo', () => {
    const shortcuts = service();
    const [a, b, c] = [owner(), owner(), owner()];
    const calls: string[] = [];
    shortcuts.register('help', () => calls.push('a') > 0, { owner: a.ref, element: document.body });
    shortcuts.register('help', () => calls.push('b') > 0, { owner: b.ref, element: document.body });
    shortcuts.register('help', () => calls.push('c') > 0, { owner: c.ref, element: document.body });

    b.destroy();
    press('F1');
    c.destroy();
    press('F1');
    a.destroy();
    const none = press('F1');

    expect(calls).toEqual(['c', 'a']);
    expect(none.defaultPrevented).toBe(false);
  });

  it('LIFO con la misma función registrada por dos dueños: morir el primero no destapa al del medio', () => {
    // Una página y un diálogo pueden registrar el mismo manejador compartido (por ejemplo «abrir ayuda»); entre los dos,
    // otra vista registra el suyo. Al morir el primer dueño, tiene que seguir actuando el del dueño más reciente.
    const shortcuts = service();
    const shared = vi.fn(() => true);
    const middle = vi.fn(() => true);
    const [first, second, last] = [owner(), owner(), owner()];
    shortcuts.register('help', shared, { owner: first.ref, element: document.body });
    shortcuts.register('help', middle, { owner: second.ref, element: document.body });
    shortcuts.register('help', shared, { owner: last.ref, element: document.body });

    first.destroy();
    press('F1');

    expect(middle).not.toHaveBeenCalled();
    expect(shared).toHaveBeenCalledTimes(1);
  });

  it('registrar con un dueño ya destruido no deja un manejador zombi', () => {
    const shortcuts = service();
    const dead = owner();
    dead.destroy();
    const zombie = vi.fn(() => true);

    try {
      shortcuts.register('search', zombie, { owner: dead.ref, element: document.body });
    } catch {
      // Rechazar el registro está bien; lo que no puede pasar es que quede activo sin forma de darlo de baja.
    }
    const event = press('KeyK', { ctrlKey: true });

    expect(zombie).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  });

  it('la baja es idempotente y no saca a otro manejador', () => {
    const shortcuts = service();
    const keep = vi.fn(() => true);
    shortcuts.register('search', keep, { owner: owner().ref, element: document.body });
    const gone = owner();
    const unregister = shortcuts.register(
      'search',
      vi.fn(() => true),
      { owner: gone.ref, element: document.body },
    );

    unregister();
    unregister();
    gone.destroy();
    press('KeyK', { ctrlKey: true });

    expect(keep).toHaveBeenCalledTimes(1);
  });

  it('un id fuera del catálogo se rechaza, también con texto raro', () => {
    const shortcuts = service();
    for (const id of ['', 'search\u0000', '\uFEFFsearch', 'SEARCH', '__proto__', 'constructor']) {
      expect(() => shortcuts.register(id, () => true, { owner: owner().ref, element: document.body })).toThrow(
        RangeError,
      );
    }
  });
});

describe('KeyboardShortcuts adversarial: modales (FR-012, historia 6 escenario 4)', () => {
  it('un diálogo aria-modal oculto (dejado en el DOM) no bloquea los atajos de la página', () => {
    const handler = vi.fn(() => true);
    service().register('search', handler, { owner: owner().ref, element: document.body });
    const { dialog } = openModal();
    dialog.hidden = true;

    press('KeyK', { ctrlKey: true });

    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('aria-modal="false" no cuenta como modal', () => {
    const handler = vi.fn(() => true);
    service().register('search', handler, { owner: owner().ref, element: document.body });
    openModal().dialog.setAttribute('aria-modal', 'false');

    press('KeyK', { ctrlKey: true });

    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('con dos modales, cerrar uno sigue bloqueando; cerrar los dos libera', () => {
    const handler = vi.fn(() => true);
    service().register('search', handler, { owner: owner().ref, element: document.body });
    const first = openModal();
    const second = openModal();

    second.dialog.remove();
    press('KeyK', { ctrlKey: true });
    expect(handler).not.toHaveBeenCalled();
    first.dialog.remove();
    press('KeyK', { ctrlKey: true });
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('el atajo del propio diálogo vale con el modal abierto', () => {
    // FR-012: «Con un modal abierto solo valen los atajos del propio diálogo». El diálogo registra su Ctrl+Enter
    // (confirmar) al abrirse y el foco está adentro: tiene que actuar.
    const shortcuts = service();
    const page = vi.fn(() => true);
    shortcuts.register('next', page, { owner: owner().ref, element: document.body });
    const { field } = openModal();
    field.focus();
    const dialogNext = vi.fn(() => true);
    shortcuts.register('next', dialogNext, { owner: owner().ref, element: field });

    const event = press('Enter', { ctrlKey: true }, field);

    expect(page).not.toHaveBeenCalled();
    expect(dialogNext).toHaveBeenCalledTimes(1);
    expect(event.defaultPrevented).toBe(true);
  });

  it('el global actúa con modal abierto y composición a la vez, desde un campo del diálogo', () => {
    const stop = vi.fn(() => true);
    service().register('testStop', stop, { owner: owner().ref, element: document.body });
    const { field } = openModal();

    const event = press('F12', { ctrlKey: true, shiftKey: true, isComposing: true }, field);

    expect(stop).toHaveBeenCalledTimes(1);
    expect(event.defaultPrevented).toBe(true);
  });
});
