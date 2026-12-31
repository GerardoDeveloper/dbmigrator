import { ChangeDetectionStrategy, Component } from '@angular/core';

import { TAB_KEY_SHORTCUTS, TabShortcuts } from '../app/keyboard/tab-shortcuts';
import { Tab } from '../shared-ui/organisms/tabs/tab';
import { Tabs } from '../shared-ui/organisms/tabs/tabs';
import { GALLERY_TEXT } from './gallery-text';

// Pestañas del segundo grupo: más de nueve, para mostrar que la 10 en adelante no lleva número ni atajo.
const MANY_TABS = 11;
const text = GALLERY_TEXT.tabs;

/** Una pestaña de ejemplo del grupo largo, con su etiqueta y su panel. */
interface DemoTab {
  readonly label: string;
  readonly panel: string;
}

/**
 * Pestañas del grupo largo, con el número en la etiqueta y en el panel.
 *
 * @returns `MANY_TABS` pestañas de ejemplo.
 * Complejidad: O(MANY_TABS), fijo.
 */
function manyTabs(): readonly DemoTab[] {
  return Array.from({ length: MANY_TABS }, (_, i) => ({
    label: text.manyTab.replace('{n}', String(i + 1)),
    panel: text.manyPanel.replace('{n}', String(i + 1)),
  }));
}

/**
 * Dos grupos de `dbm-tabs` en la galería (010 T019), conectados a los atajos con `dbmTabShortcuts`, como lo haría una
 * página: el principal, con campos, una pestaña deshabilitada y una etiqueta larga; y uno de más de nueve pestañas.
 *
 * Porqué conecta el puente: la galería es de desarrollo y puede importar `app/keyboard/`; así la prueba E2E recorre
 * `Ctrl+N`, `Ctrl+Tab` y `AltGr+2` con el servicio real.
 */
@Component({
  selector: 'dbm-gallery-tabs-demo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Tab, Tabs, TabShortcuts],
  template: `
    <p>{{ text.intro }}</p>
    <dbm-tabs dbmTabShortcuts primary data-testid="tabs-primary" [label]="text.connection" [keyShortcuts]="keys">
      <ng-template dbmTab [label]="text.general">
        <label class="field">{{ text.field }} <input data-testid="tabs-field" /></label>
      </ng-template>
      <ng-template dbmTab [label]="text.security">
        <label class="field">{{ text.certField }} <input /></label>
      </ng-template>
      <ng-template dbmTab [label]="text.disabled" disabled>{{ text.advancedText }}</ng-template>
      <ng-template dbmTab [label]="text.advanced">
        <label class="field">{{ text.hostField }} <input /></label>
      </ng-template>
    </dbm-tabs>
    <h3>{{ text.many }}</h3>
    <dbm-tabs dbmTabShortcuts data-testid="tabs-many" [label]="text.many" [keyShortcuts]="keys">
      @for (tab of many; track tab.label) {
        <ng-template dbmTab [label]="tab.label">{{ tab.panel }}</ng-template>
      }
    </dbm-tabs>
  `,
  styles: `
    .field {
      display: flex;
      flex-wrap: wrap;
      gap: var(--dbm-space-2);
      align-items: center;
    }
  `,
})
export class TabsDemo {
  /** Textos de la sección. */
  protected readonly text = text;
  /** `aria-keyshortcuts` de las pestañas numeradas, del catálogo. */
  protected readonly keys = TAB_KEY_SHORTCUTS;
  /** Pestañas del grupo largo. */
  protected readonly many = manyTabs();
}
