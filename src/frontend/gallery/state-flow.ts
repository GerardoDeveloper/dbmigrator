import { ChangeDetectionStrategy, Component, signal } from '@angular/core';

import { Button } from '../shared-ui/atoms/button/button';
import { FocusFallback } from '../shared-ui/atoms/focus-fallback/focus-fallback';
import { EmptyState } from '../shared-ui/molecules/empty-state/empty-state';
import { LoadingState } from '../shared-ui/molecules/loading-state/loading-state';
import { ErrorState } from '../shared-ui/organisms/error-state/error-state';
import { GALLERY_PROBLEM, GALLERY_TEXT } from './gallery-text';

/** Estado de la vista del recorrido. */
type FlowState = 'error' | 'loading' | 'empty';

/**
 * Recorrido de los estados de una vista en la galería (010 T016): error → carga → vacío → carga, como lo haría una página.
 *
 * Contrato: cada salida cambia el estado. «Reintentar» pasa de error a carga; «Cancelar» pasa de carga a vacío; «Cargar
 * de nuevo» pasa de vacío a carga. No hay otra transición.
 *
 * Porqué existe: es la política de foco de una página (ver `src/frontend/README.md`). Cada estado se quita con el foco
 * adentro, y el `dbmFocusFallback` de la página apunta al recuadro fijo (`stage`, `tabindex="-1"`) que no desaparece.
 * Sin ese respaldo, el foco caería en `<body>` y la galería no lo mostraría, así que la prueba E2E lo verifica.
 */
@Component({
  selector: 'dbm-gallery-state-flow',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, EmptyState, ErrorState, FocusFallback, LoadingState],
  template: `
    <div #stage class="stage" tabindex="-1" data-testid="flow-stage">
      @switch (state()) {
        @case ('error') {
          <dbm-error-state
            [dbmFocusFallback]="stage"
            [text]="problem"
            [retryLabel]="text.error.retry"
            (retry)="state.set('loading')"
          />
        }
        @case ('loading') {
          <dbm-loading-state
            [dbmFocusFallback]="stage"
            [message]="text.loading.message"
            [cancelLabel]="text.loading.cancel"
            (cancelRequested)="state.set('empty')"
          />
        }
        @case ('empty') {
          <dbm-empty-state [dbmFocusFallback]="stage" [message]="text.empty.cancelled">
            <dbm-button dbmEmptyAction variant="primary" (pressed)="state.set('loading')">
              {{ text.empty.reload }}
            </dbm-button>
          </dbm-empty-state>
        }
      }
    </div>
  `,
  styles: `
    .stage {
      padding: var(--dbm-space-4);
      border: thin solid var(--dbm-color-border);
      border-radius: var(--dbm-radius);
    }
  `,
})
export class StateFlow {
  /** Estado actual; arranca en error para que el recorrido empiece por Reintentar. */
  protected readonly state = signal<FlowState>('error');
  /** Textos de la galería. */
  protected readonly text = GALLERY_TEXT;
  /** Textos del problema que muestra el estado de error. */
  protected readonly problem = GALLERY_PROBLEM;
}
