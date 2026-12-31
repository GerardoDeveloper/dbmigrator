import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  ElementRef,
  booleanAttribute,
  computed,
  contentChildren,
  inject,
  input,
  linkedSignal,
  viewChildren,
} from '@angular/core';

import { FocusFallback } from '../../atoms/focus-fallback/focus-fallback';
import { Tab } from './tab';

/** Cuántas pestañas llevan número visible y atajo `Ctrl+N` (FR-013): de la 10 en adelante, ninguno de los dos. */
export const NUMBERED_TABS = 9;

// Tecla de la lista de pestañas → hacia dónde va el foco (WAI-ARIA Tabs). Las flechas dan la vuelta.
const MOVES: ReadonlyMap<string, 'next' | 'previous' | 'first' | 'last'> = new Map([
  ['ArrowRight', 'next'],
  ['ArrowLeft', 'previous'],
  ['Home', 'first'],
  ['End', 'last'],
] as const);

/**
 * Organismo de pestañas numeradas (010 FR-013), según el patrón *Tabs* de WAI-ARIA con activación manual.
 *
 * Contrato: cada pestaña es un `<ng-template dbmTab [label]="…">` hijo, con el contenido de su panel. Las flechas
 * izquierda y derecha, Inicio y Fin mueven el foco entre las habilitadas sin activarlas; Enter, Espacio o el clic
 * activan. Solo la pestaña activa está en el orden de Tab (`tabindex` itinerante; sin ninguna habilitada, la primera,
 * para que el teclado la alcance). Las primeras `NUMBERED_TABS` muestran su número como texto. Todos los paneles quedan
 * vivos y solo se ocultan, así lo tipeado se conserva. Si la activa se deshabilita o se quita, pasa a la primera
 * habilitada; si la que se quita tenía el foco, el foco queda en la lista y no se pierde.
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
  styles: `
    :host {
      display: block;
      min-inline-size: 0;
    }
    .list {
      display: flex;
      flex-wrap: wrap;
      gap: var(--dbm-space-1);
      border-block-end: thin solid var(--dbm-color-border);
    }
    .tab {
      display: inline-flex;
      align-items: center;
      gap: var(--dbm-space-2);
      max-inline-size: 100%;
      min-block-size: var(--dbm-space-8);
      padding: var(--dbm-space-1) var(--dbm-space-3);
      border: none;
      border-block-end: medium solid transparent;
      background-color: transparent;
      color: inherit;
      font: var(--mat-sys-label-large);
      text-align: start;
      overflow-wrap: anywhere;
      cursor: pointer;
    }
    /* La activa se marca con la barra inferior (forma, no solo color, §27.8) además de aria-selected. */
    .tab.selected {
      border-block-end-color: var(--dbm-color-primary);
      color: var(--dbm-color-primary);
    }
    .tab[aria-disabled='true'] {
      color: var(--dbm-color-text-muted);
      cursor: auto;
    }
    .number {
      font-variant-numeric: tabular-nums;
      color: var(--dbm-color-text-muted);
    }
    .panel {
      padding-block: var(--dbm-space-4);
    }
    @media (forced-colors: active) {
      .tab {
        border-block-end-color: Canvas;
      }
      .tab.selected {
        border-block-end-color: Highlight;
      }
      .tab[aria-disabled='true'] {
        color: GrayText;
      }
    }
  `,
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
    computation: (enabled, previous) => {
      const kept = previous?.value;
      return kept !== undefined && kept !== null && enabled.includes(kept) ? kept : (enabled[0] ?? null);
    },
  });
  /** La única pestaña en el orden de Tab. */
  protected readonly roving = computed(() => this.active() ?? this.tabs()[0] ?? null);

  private readonly buttons = viewChildren<ElementRef<HTMLButtonElement>>('tabButton');
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly document = inject(DOCUMENT);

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
    const move = MOVES.get(event.key);
    const modified = event.ctrlKey || event.altKey || event.metaKey || event.shiftKey;
    if (move === undefined || modified) {
      return;
    }
    event.preventDefault();
    const enabled = this.enabled();
    if (move === 'first' || move === 'last') {
      this.focusTab(move === 'first' ? enabled[0] : enabled.at(-1));
      return;
    }
    this.focusTab(this.nextEnabled(this.focusedIndex(), move === 'next' ? 1 : -1));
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
   * La primera pestaña habilitada a partir de una posición, en una dirección y dando la vuelta.
   *
   * @param from - Posición de partida (no se cuenta).
   * @param step - `1` hacia la derecha, `-1` hacia la izquierda.
   * @returns La pestaña, o `undefined` si no hay ninguna habilitada.
   * Complejidad: O(t); t = pestañas.
   */
  private nextEnabled(from: number, step: 1 | -1): Tab | undefined {
    const tabs = this.tabs();
    for (let offset = 1; offset <= tabs.length; offset += 1) {
      const tab = tabs[(((from + step * offset) % tabs.length) + tabs.length) % tabs.length];
      if (tab !== undefined && !tab.disabled()) {
        return tab;
      }
    }
    return undefined;
  }

  /**
   * Activa la habilitada vecina de la activa.
   *
   * @param step - `1` siguiente, `-1` anterior.
   * @returns `false` si no hay ninguna habilitada.
   */
  private activateRelative(step: 1 | -1): boolean {
    // Sin activa no hay ninguna habilitada (ver `active`): no hay a dónde ir.
    const current = this.active();
    const target = current === null ? undefined : this.nextEnabled(this.tabs().indexOf(current), step);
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
