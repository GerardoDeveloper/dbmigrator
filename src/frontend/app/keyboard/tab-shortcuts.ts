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
 * elección segura. Con un modal abierto solo cuentan los grupos de adentro (FR-012: los atajos del propio diálogo). Sin
 * grupo elegido, el manejador devuelve `false` y la tecla sigue su curso.
 *
 * Porqué cada grupo registra los atajos con su elemento, aunque todos eligen con la misma regla: así el servicio sabe
 * que hay un manejador dentro del modal y se lo da, sin un ámbito nuevo.
 *
 * Patrón: Mediator (registro de grupos), porque los grupos no se conocen entre sí y alguien tiene que decidir a cuál le
 * toca cada tecla con la regla de NC-010.6; vive una sola instancia en el inyector raíz, inyectada, sin estado estático.
 */
@Injectable({ providedIn: 'root' })
class TabGroups {
  private readonly groups = new Set<TabGroup>();
  private readonly shortcuts = inject(KeyboardShortcuts);

  /**
   * Conecta un grupo y registra sus atajos hasta que se destruya su dueño.
   *
   * @param group - El organismo y su elemento.
   * @param owner - `DestroyRef` del grupo.
   * @throws {RangeError} Si el catálogo inyectado no tiene alguno de los atajos de pestañas.
   * Efectos: once altas en `KeyboardShortcuts` (`Ctrl+1`…`Ctrl+9`, `Ctrl+Tab` y `Ctrl+Shift+Tab`), todas con la
   * misma baja que el `owner`. Complejidad: O(1) (once registros).
   */
  add(group: TabGroup, owner: DestroyRef): void {
    this.groups.add(group);
    owner.onDestroy(() => {
      this.groups.delete(group);
    });
    const registration = { owner, element: group.element };
    for (const n of TAB_NUMBERS) {
      this.shortcuts.register(
        tabShortcutId(n),
        (modal) => this.target(modal)?.activateNumber(n) ?? false,
        registration,
      );
    }
    this.shortcuts.register('nextTab', (modal) => this.target(modal)?.activateNext() ?? false, registration);
    this.shortcuts.register('previousTab', (modal) => this.target(modal)?.activatePrevious() ?? false, registration);
  }

  /**
   * El grupo sobre el que actúa un atajo de pestañas ahora.
   *
   * @param modal - El modal abierto de más arriba, o `null`: con modal, solo cuentan los grupos de adentro.
   * @returns El grupo con el foco (el más interno), si no el único `primary`, si no `undefined`.
   * Complejidad: O(g·p); g = grupos conectados, p = profundidad del DOM (por `contains`).
   */
  private target(modal: Element | null): Tabs | undefined {
    const groups =
      modal === null ? [...this.groups] : [...this.groups].filter((group) => modal.contains(group.element));
    return innermostFocused(groups)?.tabs ?? onlyPrimary(groups)?.tabs;
  }
}

/**
 * El grupo con el foco; con grupos anidados que lo contienen, el más interno.
 *
 * @param groups - Los grupos candidatos.
 * @returns El grupo, o `undefined` si el foco no está en ninguno.
 * Complejidad: O(g·p); g = grupos, p = profundidad del DOM (por `contains`).
 */
function innermostFocused(groups: readonly TabGroup[]): TabGroup | undefined {
  let focused: TabGroup | undefined;
  for (const group of groups) {
    if (group.tabs.containsFocus() && (focused === undefined || focused.element.contains(group.element))) {
      focused = group;
    }
  }
  return focused;
}

/**
 * El único grupo `primary`.
 *
 * @param groups - Los grupos candidatos.
 * @returns El grupo, o `undefined` si no hay ninguno o hay más de uno (error de la página, sin elección segura).
 * Complejidad: O(g); g = grupos.
 */
function onlyPrimary(groups: readonly TabGroup[]): TabGroup | undefined {
  const primaries = groups.filter((group) => group.tabs.primary());
  return primaries.length === 1 ? primaries[0] : undefined;
}

/**
 * Conecta un `dbm-tabs` con los atajos de pestañas mientras exista: `<dbm-tabs dbmTabShortcuts [keyShortcuts]="…">`.
 *
 * Contrato: la página la pone sobre cada grupo que tiene que responder a `Ctrl+N` y `Ctrl+Tab`, y le pasa
 * `TAB_KEY_SHORTCUTS` en `keyShortcuts` para declarar los atajos en `aria-keyshortcuts` (FR-012).
 *
 * Patrón: Adapter, porque traduce la API agnóstica de `Tabs` (`activateNumber`, `activateNext`, `activatePrevious`) al
 * contrato `ShortcutHandler` de `KeyboardShortcuts`; así el organismo de `shared-ui/` no conoce el servicio (FR-011).
 */
@Directive({ selector: 'dbm-tabs[dbmTabShortcuts]' })
export class TabShortcuts {
  /**
   * Da de alta el grupo del `dbm-tabs` donde está la directiva en `TabGroups`.
   *
   * Porqué en el constructor: los atajos tienen que existir antes del primer `keydown` y viven lo mismo que el grupo.
   * La baja la hace el `DestroyRef` de la directiva, así que no hay un `ngOnDestroy` que llamar.
   *
   * Efectos: el alta de once registros (ver `TabGroups.add`). Complejidad: O(1).
   */
  constructor() {
    inject(TabGroups).add(
      { tabs: inject(Tabs), element: inject<ElementRef<HTMLElement>>(ElementRef).nativeElement },
      inject(DestroyRef),
    );
  }
}
