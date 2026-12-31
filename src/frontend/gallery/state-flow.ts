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
 * Muestra `dbmFocusFallback` del lado de la página: cada estado se quita con el foco adentro (Reintentar, Cancelar,
 * Cargar de nuevo) y el foco pasa al recuadro fijo (`stage`, `tabindex="-1"`) en vez de quedar en `<body>`. Es la regla
 * que el README pide a una página que quita una molécula entera.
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
