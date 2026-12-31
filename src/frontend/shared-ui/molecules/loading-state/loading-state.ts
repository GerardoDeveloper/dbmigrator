import { ChangeDetectionStrategy, Component, DestroyRef, inject, input, output, signal } from '@angular/core';

import { Button } from '../../atoms/button/button';
import { FocusFallback } from '../../atoms/focus-fallback/focus-fallback';
import { Skeleton } from '../../atoms/skeleton/skeleton';

/** Una carga que dura más que esto muestra qué se está haciendo y la opción de cancelar (§27.4), en milisegundos. */
export const SLOW_LOADING_MS = 2000;

// Líneas del skeleton por defecto, cuando quien usa la molécula no proyecta uno con la forma de su contenido.
const DEFAULT_LINES = 3;

/**
 * Molécula de estado de carga (§27.4, «Cargando»): skeleton con la forma del contenido y, si la carga pasa de
 * `SLOW_LOADING_MS`, el texto de qué se está haciendo y la opción de cancelar.
 *
 * Contrato:
 * - Contenido proyectado: el skeleton con la forma del contenido; sin nada, un `dbm-skeleton` de tres líneas.
 * - `message`: qué se está haciendo, ya traducido («Leyendo el esquema: 120 de 450 tablas»). Puede cambiar en vivo; se
 *   muestra desde `SLOW_LOADING_MS` y se anuncia con `aria-live="polite"` (§27.8). La región existe desde el principio,
 *   vacía, para que el lector de pantalla anuncie el texto cuando llega. El ritmo de cambios (≤ 4/s, §27.9) es de quien
 *   la usa.
 * - `cancelLabel` (obligatoria): texto del botón cancelar, ya traducido. Vacío, no hay botón.
 * - `cancelRequested`: se emite al activar «Cancelar».
 * El temporizador arranca al crearse y se limpia al destruirse. Si el botón desaparece con el foco, el foco queda en la
 * molécula.
 */
@Component({
  selector: 'dbm-loading-state',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, FocusFallback, Skeleton],
  template: `
    <div #root class="root" tabindex="-1">
      <div class="shape">
        <ng-content><dbm-skeleton [lines]="defaultLines" /></ng-content>
      </div>
      <p class="status" role="status" aria-live="polite">
        @if (slow()) {
          {{ message() }}
        }
      </p>
      @if (slow() && cancelLabel()) {
        <dbm-button class="cancel" [dbmFocusFallback]="root" (pressed)="cancelRequested.emit()">
          {{ cancelLabel() }}
        </dbm-button>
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
      align-items: flex-start;
      overflow-wrap: anywhere;
    }
    .shape {
      align-self: stretch;
    }
    /* Números tabulares en contadores (§27.2): «120 de 450» no baila al cambiar. */
    .status {
      margin: var(--dbm-space-3) 0 0;
      max-inline-size: 100%;
      color: var(--dbm-color-text-muted);
      font-variant-numeric: tabular-nums;
    }
    .status:empty {
      margin: 0;
    }
    .cancel {
      margin-block-start: var(--dbm-space-3);
    }
  `,
})
export class LoadingState {
  /** Qué se está haciendo, ya traducido. Se muestra cuando la carga pasa de `SLOW_LOADING_MS`. */
  readonly message = input('');
  /**
   * Texto del botón cancelar, ya traducido. Obligatorio, porque toda carga se puede cancelar (§27.4, §27.9); vacío, sin
   * botón.
   */
  readonly cancelLabel = input.required<string>();
  /** Se emite al activar «Cancelar». */
  readonly cancelRequested = output();

  /** La carga ya pasó de `SLOW_LOADING_MS`. */
  protected readonly slow = signal(false);
  /** Líneas del skeleton por defecto. */
  protected readonly defaultLines = DEFAULT_LINES;

  /** Arranca el plazo de `SLOW_LOADING_MS` y lo limpia al destruirse: una molécula destruida no cambia su estado. */
  constructor() {
    const timer = setTimeout(() => {
      this.slow.set(true);
    }, SLOW_LOADING_MS);
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(timer);
    });
  }
}
