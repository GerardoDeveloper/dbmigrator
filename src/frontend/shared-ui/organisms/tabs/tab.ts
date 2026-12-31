import { _IdGenerator } from '@angular/cdk/a11y';
import { Directive, TemplateRef, booleanAttribute, inject, input } from '@angular/core';

/**
 * Una pestaña de `dbm-tabs`: su etiqueta, si está deshabilitada y el contenido de su panel (010 FR-013).
 *
 * Contrato: va sobre un `<ng-template>` dentro de `dbm-tabs`; el contenido del template es el panel. `dbm-tabs` dibuja
 * la pestaña y el panel, y mantiene el panel vivo mientras la pestaña exista, así lo tipeado no se pierde al cambiar de
 * pestaña. Los `id` de la pestaña y del panel son únicos en el documento (los da el generador del CDK).
 */
@Directive({ selector: 'ng-template[dbmTab]' })
export class Tab {
  /** Etiqueta visible, ya traducida. */
  readonly label = input.required<string>();
  /** Deshabilitada: no se activa con el clic, Enter, Espacio ni `Ctrl+N`, y las flechas la saltean. */
  readonly disabled = input(false, { transform: booleanAttribute });

  /** Contenido del panel. */
  readonly template = inject<TemplateRef<unknown>>(TemplateRef);
  /** `id` del botón de la pestaña. */
  readonly tabId: string;
  /** `id` del panel. */
  readonly panelId: string;

  constructor() {
    const id = inject(_IdGenerator).getId('dbm-tab-');
    this.tabId = id;
    this.panelId = `${id}-panel`;
  }
}
