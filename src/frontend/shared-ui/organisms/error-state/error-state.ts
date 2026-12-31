import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { Button } from '../../atoms/button/button';
import { FocusFallback } from '../../atoms/focus-fallback/focus-fallback';
import { ProblemMessage, type ProblemText } from '../../molecules/problem-message/problem-message';

// Un carácter que se ve: ni espacio ni de control, formato o sin asignar (Unicode «C»: NUL, U+200B, U+2060…).
const VISIBLE_CHARACTER = /[^\s\p{C}]/u;

/**
 * Detalle técnico de un error, con los textos de su parte ya traducidos.
 *
 * `label` es el disparador («Ver detalle técnico»), `copyLabel` el botón de copiar y `text` el detalle tal cual.
 */
export interface ErrorDetail {
  readonly label: string;
  readonly copyLabel: string;
  readonly text: string;
}

/**
 * Organismo de estado de error (§27.4, «Error»): el problema en línea con «Qué pasó / Por qué puede ser / Qué hacer»,
 * el botón «Reintentar» y «Ver detalle técnico», colapsado y copiable.
 *
 * Contrato:
 * - `text` (obligatoria): los textos del problema (`ProblemText`), que dibuja `dbm-problem-message`.
 * - `retryLabel` (obligatoria): el texto del botón; `retry` se emite al activarlo.
 * - `detail`: el detalle técnico. Sin detalle, o con un texto sin ningún carácter visible, esa parte no aparece. Va en un `<details>`
 *   nativo: colapsado por defecto, se abre con Enter o Espacio y su texto se puede seleccionar.
 * - `copyDetail`: se emite con el texto del detalle al activar «Copiar». El organismo no toca el portapapeles: esa E/S
 *   la hace la página por su Facade.
 * Porqué no fija `role="alert"`: es un mensaje en línea en el lugar del problema, no una interrupción; si un error es
 * crítico, quien lo usa lo anuncia (§27.8: `assertive` solo para errores críticos). Si el detalle desaparece con el foco
 * adentro, el foco queda en el organismo.
 */
@Component({
  selector: 'dbm-error-state',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, FocusFallback, ProblemMessage],
  template: `
    <div #root class="root" tabindex="-1">
      <dbm-problem-message [text]="text()">
        <dbm-button (pressed)="retry.emit()">{{ retryLabel() }}</dbm-button>
      </dbm-problem-message>
      @if (shownDetail(); as shown) {
        <details class="detail" [dbmFocusFallback]="root">
          <summary>{{ shown.label }}</summary>
          <pre class="detail-text">{{ shown.text }}</pre>
          <dbm-button (pressed)="copyDetail.emit(shown.text)">{{ shown.copyLabel }}</dbm-button>
        </details>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    .root {
      display: flex;
      flex-direction: column;
      gap: var(--dbm-space-3);
    }
    .detail {
      overflow-wrap: anywhere;
    }
    /* Objetivo de al menos 24 px de alto (§27.8): 20 px de línea más 4 px de cada lado. */
    summary {
      padding-block: var(--dbm-space-1);
      color: var(--dbm-color-primary);
      font: var(--mat-sys-label-large);
      cursor: pointer;
    }
    .detail-text {
      margin: var(--dbm-space-2) 0 var(--dbm-space-3);
      padding: var(--dbm-space-3);
      border: thin solid var(--dbm-color-border);
      border-radius: var(--dbm-radius);
      font: var(--mat-sys-body-medium);
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
  `,
})
export class ErrorState {
  /** Textos del problema, ya traducidos. */
  readonly text = input.required<ProblemText>();
  /** Texto del botón «Reintentar», ya traducido. */
  readonly retryLabel = input.required<string>();
  /** Detalle técnico; sin él, la parte no aparece. */
  readonly detail = input<ErrorDetail>();
  /** Se emite al activar «Reintentar». */
  readonly retry = output();
  /** Se emite con el texto del detalle al activar «Copiar». */
  readonly copyDetail = output<string>();

  /**
   * El detalle que se muestra: `undefined` si no hay o si su texto está en blanco, es decir, sin ningún carácter visible.
   * Complejidad: O(t); t = largo del texto.
   */
  protected readonly shownDetail = computed(() => {
    const detail = this.detail();
    return detail !== undefined && VISIBLE_CHARACTER.test(detail.text) ? detail : undefined;
  });
}
