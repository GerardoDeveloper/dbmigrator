// Puente entre los grupos de pestañas (`dbm-tabs`, agnóstico) y el servicio de atajos (010 FR-013, NC-010.6): registra
// `Ctrl+1`…`Ctrl+9`, `Ctrl+Tab` y `Ctrl+Shift+Tab` una sola vez y elige sobre qué grupo actúan.
import { DestroyRef, Directive, ElementRef, Injectable, inject } from '@angular/core';

import { Tabs } from '../../shared-ui/organisms/tabs/tabs';
import { ariaKeyShortcuts } from './key-combo';
import { KeyboardShortcuts } from './keyboard-shortcuts';
import { TAB_NUMBERS, shortcutById, tabShortcutId } from './shortcuts';

/** `aria-keyshortcuts` de las pestañas 1 a 9, desde el catálogo: va en la entrada `keyShortcuts` de `dbm-tabs`. */
export const TAB_KEY_SHORTCUTS: readonly string[] = TAB_NUMBERS.map((n) =>
  ariaKeyShortcuts(shortcutById(tabShortcutId(n)).combo),
);

/** Un grupo conectado: el organismo y su elemento. */
interface TabGroup {
  readonly tabs: Tabs;
  readonly element: HTMLElement;
}

/**
 * Grupos de pestañas vivos y a cuál le toca un atajo de pestañas.
 *
 * Regla (NC-010.6): actúa el grupo que contiene el foco (el más interno, si hay grupos anidados); si el foco no está en
 * ninguno, el único marcado `primary`. Con dos o más `primary` no actúa ninguno: es un error de la página y no hay una
 * elección segura. Sin grupo elegido, el manejador devuelve `false` y la tecla sigue su curso.
 */
@Injectable({ providedIn: 'root' })
class TabGroups {
  private readonly groups = new Set<TabGroup>();

  constructor() {
    const shortcuts = inject(KeyboardShortcuts);
    const owner = inject(DestroyRef);
    for (const n of TAB_NUMBERS) {
      shortcuts.register(tabShortcutId(n), () => this.target()?.activateNumber(n) ?? false, owner);
    }
    shortcuts.register('nextTab', () => this.target()?.activateNext() ?? false, owner);
    shortcuts.register('previousTab', () => this.target()?.activatePrevious() ?? false, owner);
  }

  /**
   * Conecta un grupo hasta que se llame a la función devuelta.
   *
   * @param group - El organismo y su elemento.
   * @returns La desconexión.
   * Complejidad: O(1).
   */
  add(group: TabGroup): () => void {
    this.groups.add(group);
    return () => {
      this.groups.delete(group);
    };
  }

  /**
   * El grupo sobre el que actúa un atajo de pestañas ahora.
   *
   * @returns El grupo con el foco (el más interno), si no el único `primary`, si no `undefined`.
   * Complejidad: O(g·p); g = grupos conectados, p = profundidad del DOM (por `contains`).
   */
  private target(): Tabs | undefined {
    let focused: TabGroup | undefined;
    let primary: TabGroup | undefined;
    let primaries = 0;
    for (const group of this.groups) {
      if (group.tabs.containsFocus() && (focused === undefined || focused.element.contains(group.element))) {
        focused = group;
      }
      if (group.tabs.primary()) {
        primary = group;
        primaries += 1;
      }
    }
    return focused?.tabs ?? (primaries === 1 ? primary?.tabs : undefined);
  }
}

/**
 * Conecta un `dbm-tabs` con los atajos de pestañas mientras exista: `<dbm-tabs dbmTabShortcuts [keyShortcuts]="…">`.
 *
 * Contrato: la página la pone sobre cada grupo que tiene que responder a `Ctrl+N` y `Ctrl+Tab`, y le pasa
 * `TAB_KEY_SHORTCUTS` en `keyShortcuts` para declarar los atajos en `aria-keyshortcuts` (FR-012).
 */
@Directive({ selector: 'dbm-tabs[dbmTabShortcuts]' })
export class TabShortcuts {
  constructor() {
    const disconnect = inject(TabGroups).add({
      tabs: inject(Tabs),
      element: inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
    });
    inject(DestroyRef).onDestroy(disconnect);
  }
}
