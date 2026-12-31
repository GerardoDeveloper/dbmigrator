import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  ElementRef,
  booleanAttribute,
  computed,
  contentChildren,
  effect,
  inject,
  input,
  linkedSignal,
  untracked,
  viewChild,
  viewChildren,
} from '@angular/core';

import { FocusFallback } from '../../atoms/focus-fallback/focus-fallback';
import { Tab } from './tab';
import { TAB_MOVES, moveTarget, nextEnabled } from './tab-order';

/** Cuántas pestañas llevan número visible y atajo `Ctrl+N` (FR-013): de la 10 en adelante, ninguno de los dos. */
export const NUMBERED_TABS = 9;

/**
 * Organismo de pestañas numeradas (010 FR-013), según el patrón *Tabs* de WAI-ARIA con activación manual.
 *
 * Contrato: cada pestaña es un `<ng-template dbmTab [label]="…">` hijo, con el contenido de su panel. Las flechas
 * izquierda y derecha, Inicio y Fin mueven el foco entre las habilitadas sin activarlas; Enter, Espacio o el clic
 * activan. Solo la pestaña activa está en el orden de Tab (`tabindex` itinerante; sin ninguna habilitada, la primera,
 * para que el teclado la alcance). Las primeras `NUMBERED_TABS` muestran su número como texto. Todos los paneles quedan
 * vivos y solo se ocultan, así lo tipeado se conserva. Si la activa se deshabilita o se quita, pasa a la primera
 * habilitada; si la que se quita tenía el foco, o su panel lo tenía y queda oculto, el foco pasa a la lista y no se
 * pierde (WCAG 2.4.3).
 *
 * Agnóstico (FR-011): no conoce el servicio de atajos. Expone `activateNumber`, `activateNext`, `activatePrevious` y
 * `containsFocus` para que el puente de `app/keyboard/` conecte `Ctrl+1`…`Ctrl+9` y `Ctrl+Tab`, y `primary` para que
 * elija este grupo cuando el foco no está en ninguno (NC-010.6). `keyShortcuts` da el `aria-keyshortcuts` de cada
 * pestaña numerada.
 *
 * Porqué no `MatTabGroup` ni `FocusKeyManager`: `MatTabGroup` elige por índice (insertar una pestaña antes cambia la
 * activa), pagina en vez de partir las etiquetas y no expone cómo enfocar una pestaña sin API privada; `FocusKeyManager`
 * guarda su propio índice activo, que habría que sincronizar con el foco real y con la lista en vivo. Acá el foco se lee
 * del documento en cada tecla, sin estado que se desincronice.
 */
@Component({
  selector: 'dbm-tabs',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgTemplateOutlet, FocusFallback],
  template: `
    @if (tabs().length > 0) {
      <div #list role="tablist" class="list" tabindex="-1" [attr.aria-label]="label()" (keydown)="onKeydown($event)">
        @for (tab of tabs(); track tab; let i = $index) {
          <button
            #tabButton
            type="button"
            role="tab"
            class="tab"
            [id]="tab.tabId"
            [class.selected]="tab === active()"
            [attr.aria-selected]="tab === active()"
            [attr.aria-controls]="tab.panelId"
            [attr.aria-disabled]="tab.disabled() || null"
            [attr.aria-keyshortcuts]="i < numbered ? (keyShortcuts()[i] ?? null) : null"
            [tabIndex]="tab === roving() ? 0 : -1"
            [dbmFocusFallback]="list"
            (click)="select(tab)"
          >
            @if (i < numbered) {
              <span class="number">{{ i + 1 }}</span>
            }
            {{ tab.label() }}
          </button>
        }
      </div>
      @for (tab of tabs(); track tab) {
        <div
          #panel
          role="tabpanel"
          class="panel"
          tabindex="0"
          [id]="tab.panelId"
          [attr.aria-labelledby]="tab.tabId"
          [hidden]="tab !== active()"
          [dbmFocusFallback]="list"
        >
          <ng-container [ngTemplateOutlet]="tab.template" />
        </div>
      }
    }
  `,
  styleUrl: './tabs.css',
})
export class Tabs {
  /** Nombre accesible de la lista de pestañas, ya traducido. */
  readonly label = input.required<string>();
  /** Grupo principal de la página: recibe `Ctrl+N` si el foco no está en ningún grupo (NC-010.6). Uno por página. */
  readonly primary = input(false, { transform: booleanAttribute });
  /** `aria-keyshortcuts` de las pestañas numeradas, por posición (el puente de `app/keyboard/` da `Control+1`…). */
  readonly keyShortcuts = input<readonly string[]>([]);

  /** Las pestañas, en orden del documento. */
  protected readonly tabs = contentChildren(Tab);
  protected readonly numbered = NUMBERED_TABS;

  private readonly enabled = computed(() => this.tabs().filter((tab) => !tab.disabled()));
  /** Pestaña activa: la elegida mientras siga habilitada; si no, la primera habilitada. Complejidad: O(t); t = pestañas. */
  protected readonly active = linkedSignal<readonly Tab[], Tab | null>({
    source: this.enabled,
    /**
     * Calcula la pestaña activa cada vez que cambia el conjunto de habilitadas.
     *
     * Porqué conservar la activa: una pestaña nueva o deshabilitada en otra parte no debe mover al usuario de la suya.
     * Solo cae a la primera habilitada cuando la activa dejó de estar en la lista.
     *
     * @param enabled - Pestañas habilitadas, en orden del documento.
     * @param previous - Fuente y valor anteriores de `active`; `undefined` en el primer cálculo.
     * @returns La activa anterior si sigue habilitada; si no, la primera habilitada; `null` si no hay ninguna.
     * Complejidad: O(t); t = pestañas (la búsqueda con `includes` corre una sola vez por cambio).
     */
    computation: (enabled, previous) => {
      const kept = previous?.value;
      return kept !== undefined && kept !== null && enabled.includes(kept) ? kept : (enabled[0] ?? null);
    },
  });
  /** La única pestaña en el orden de Tab. */
  protected readonly roving = computed(() => this.active() ?? this.tabs()[0] ?? null);

  private readonly buttons = viewChildren<ElementRef<HTMLButtonElement>>('tabButton');
  private readonly panels = viewChildren<ElementRef<HTMLElement>>('panel');
  private readonly list = viewChild<ElementRef<HTMLElement>>('list');
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly document = inject(DOCUMENT);

  /**
   * Registra el efecto que mantiene el foco visible cuando cambia la pestaña activa.
   *
   * Contrato: el efecto corre en cada cambio de `active`, antes de que Angular actualice la vista. Así el panel que se
   * oculta todavía tiene el foco, y `keepFocusVisible` puede pasarlo a la lista sin que se pierda.
   *
   * Efectos: puede mover el foco a la lista; no toca el DOM ni el estado de las pestañas. Complejidad: O(t·p) por
   * cambio; t = pestañas, p = profundidad del foco.
   */
  constructor() {
    // Un efecto de componente corre antes de refrescar la vista: el panel que se va a ocultar todavía tiene el foco.
    effect(() => {
      const active = this.active();
      untracked(() => {
        this.keepFocusVisible(active);
      });
    });
  }

  /**
   * Activa la pestaña N (de 1 a `NUMBERED_TABS`) y le pone el foco, como pide `Ctrl+N`.
   *
   * @param n - Número visible de la pestaña.
   * @returns `true` si la activó; `false` si no hay pestaña N con número o está deshabilitada.
   * Complejidad: O(1).
   */
  activateNumber(n: number): boolean {
    const tab = Number.isInteger(n) && n >= 1 && n <= NUMBERED_TABS ? this.tabs()[n - 1] : undefined;
    if (tab === undefined || tab.disabled()) {
      return false;
    }
    this.activate(tab);
    return true;
  }

  /**
   * Activa la pestaña habilitada siguiente a la activa, dando la vuelta, y le pone el foco (`Ctrl+Tab`).
   *
   * @returns `false` si no hay ninguna habilitada.
   * Complejidad: O(t); t = pestañas.
   */
  activateNext(): boolean {
    return this.activateRelative(1);
  }

  /**
   * Activa la pestaña habilitada anterior a la activa, dando la vuelta, y le pone el foco (`Ctrl+Shift+Tab`).
   *
   * @returns `false` si no hay ninguna habilitada.
   * Complejidad: O(t); t = pestañas.
   */
  activatePrevious(): boolean {
    return this.activateRelative(-1);
  }

  /**
   * Si el foco está dentro del grupo: en la lista o en un panel.
   *
   * @returns `true` si el elemento enfocado del documento es descendiente del grupo.
   * Complejidad: O(p); p = profundidad del elemento enfocado.
   */
  containsFocus(): boolean {
    return this.host.nativeElement.contains(this.document.activeElement);
  }

  /**
   * Activa una pestaña elegida con el clic, Enter o Espacio, salvo que esté deshabilitada.
   *
   * @param tab - La pestaña.
   */
  protected select(tab: Tab): void {
    if (!tab.disabled()) {
      this.active.set(tab);
    }
  }

  /**
   * Mueve el foco entre las pestañas habilitadas con flechas, Inicio y Fin, sin activarlas (activación manual).
   *
   * Porqué ignora los modificadores: `Alt+←` es «Volver» y `Ctrl+Inicio` es del lector de pantalla o del navegador.
   *
   * @param event - El `keydown` de la lista.
   * Efectos: foco y `preventDefault` solo si la tecla es de navegación. Complejidad: O(t); t = pestañas.
   */
  protected onKeydown(event: KeyboardEvent): void {
    const move = TAB_MOVES.get(event.key);
    const modified = event.ctrlKey || event.altKey || event.metaKey || event.shiftKey;
    if (move === undefined || modified) {
      return;
    }
    event.preventDefault();
    this.focusTab(moveTarget(this.tabs(), this.focusedIndex(), move));
  }

  /**
   * Posición de la pestaña con el foco, de donde parten las flechas.
   *
   * @returns La posición del botón enfocado; con el foco en la lista (la pestaña que lo tenía se quitó), la de la
   * pestaña que está en el orden de Tab.
   * Complejidad: O(t); t = pestañas.
   */
  private focusedIndex(): number {
    const focused = this.buttons().findIndex((button) => button.nativeElement === this.document.activeElement);
    const roving = this.roving();
    if (focused !== -1 || roving === null) {
      return Math.max(focused, 0);
    }
    return this.tabs().indexOf(roving);
  }

  /**
   * Activa la habilitada vecina de la activa.
   *
   * Efectos: activa la pestaña y le pone el foco (`activate`). No hace nada si no hay activa, porque sin activa no hay
   * ninguna habilitada. Complejidad: O(t); t = pestañas.
   *
   * @param step - `1` siguiente, `-1` anterior.
   * @returns `false` si no hay ninguna habilitada.
   */
  private activateRelative(step: 1 | -1): boolean {
    // Sin activa no hay ninguna habilitada (ver `active`): no hay a dónde ir.
    const current = this.active();
    const target = current === null ? undefined : nextEnabled(this.tabs(), this.tabs().indexOf(current), step);
    if (target === undefined) {
      return false;
    }
    this.activate(target);
    return true;
  }

  /**
   * Activa una pestaña y le pone el foco.
   *
   * @param tab - Pestaña habilitada.
   */
  private activate(tab: Tab): void {
    this.active.set(tab);
    this.focusTab(tab);
  }

  /**
   * Si el foco está en un panel que no es el de la activa (va a quedar oculto), lo pasa a la lista.
   *
   * Porqué acá y no en `dbmFocusFallback`: esa directiva cubre la parte que desaparece; un panel oculto sigue vivo, y
   * quien sabe que se oculta es este organismo, al cambiar la activa.
   *
   * @param active - La pestaña activa nueva, o `null` si no queda ninguna habilitada.
   * Efectos: puede mover el foco a la lista. Complejidad: O(t·p); t = pestañas, p = profundidad del foco.
   */
  private keepFocusVisible(active: Tab | null): void {
    const focused = this.document.activeElement;
    const panel = this.panels().find((ref) => ref.nativeElement.contains(focused));
    if (panel !== undefined && panel.nativeElement.id !== active?.panelId) {
      this.list()?.nativeElement.focus({ preventScroll: true });
    }
  }

  /**
   * Pone el foco en el botón de una pestaña.
   *
   * @param tab - La pestaña, o `undefined` para no hacer nada.
   * Complejidad: O(t); t = pestañas.
   */
  private focusTab(tab: Tab | undefined): void {
    const index = tab === undefined ? -1 : this.tabs().indexOf(tab);
    this.buttons()[index]?.nativeElement.focus();
  }
}
