import { Directive, Injectable, TemplateRef, booleanAttribute, inject, input } from '@angular/core';

/**
 * Reparte los `id` de las pestañas: `dbm-tab-1`, `dbm-tab-2`… sin repetir mientras viva la app.
 *
 * Patrón: ninguno de catálogo. Es una instancia por inyector raíz, inyectada, en vez de un contador global del módulo
 * (prohibido por Art. XVIII) o de `_IdGenerator`, que es API privada del CDK.
 */
@Injectable({ providedIn: 'root' })
class TabIds {
  private last = 0;

  /**
   * Entrega el siguiente `id` libre y avanza el contador.
   *
   * Efectos: modifica el contador de la instancia; no hay E/S. La primera llamada devuelve `dbm-tab-1`. No es
   * idempotente: cada llamada devuelve un `id` nuevo.
   *
   * @returns Un `id` que esta instancia no entregó antes. Complejidad: O(1).
   */
  next(): string {
    this.last += 1;
    return `dbm-tab-${String(this.last)}`;
  }
}

/**
 * Una pestaña de `dbm-tabs`: su etiqueta, si está deshabilitada y el contenido de su panel (010 FR-013).
 *
 * Contrato: va sobre un `<ng-template>` dentro de `dbm-tabs`; el contenido del template es el panel. `dbm-tabs` dibuja
 * la pestaña y el panel, y mantiene el panel vivo mientras la pestaña exista, así lo tipeado no se pierde al cambiar de
 * pestaña. Los `id` de la pestaña y del panel son únicos en el documento (los reparte `TabIds`, uno por app).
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

  /**
   * Fija los `id` de la pestaña y de su panel con `TabIds`.
   *
   * Porqué un repartidor de la raíz y no uno por grupo: los `id` tienen que ser únicos en todo el documento, porque
   * `aria-controls` y `aria-labelledby` los buscan por `id`, y otro `dbm-tabs` en la pantalla no puede reusarlos.
   *
   * Efectos: consume un `id` de `TabIds` (prefijo `dbm-tab-`). Complejidad: O(1).
   */
  constructor() {
    const id = inject(TabIds).next();
    this.tabId = id;
    this.panelId = `${id}-panel`;
  }
}
