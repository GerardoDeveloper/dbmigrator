import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * Molécula de estado vacío (§27.4): ilustración simple, explicación y acción («Todavía no tenés conexiones. Creá la
 * primera para empezar.» [Nueva conexión]).
 *
 * Contrato:
 * - `message` (obligatoria): la explicación, ya traducida.
 * - `[dbmEmptyIllustration]`: ranura de la ilustración. Es decorativa: queda fuera del árbol de accesibilidad, así que
 *   no lleva nada enfocable ni información que no diga `message`.
 * - `[dbmEmptyAction]`: ranura de la acción (por ejemplo un `dbm-button`), en el orden de Tab después del texto.
 * Una ranura sin nada proyectado no ocupa lugar. No tiene efectos ni estado.
 */
@Component({
  selector: 'dbm-empty-state',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="illustration" aria-hidden="true"><ng-content select="[dbmEmptyIllustration]" /></div>
    <p class="message">{{ message() }}</p>
    <div class="action"><ng-content select="[dbmEmptyAction]" /></div>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: var(--dbm-space-4);
      padding: var(--dbm-space-6);
      text-align: center;
      overflow-wrap: anywhere;
    }
    .message {
      margin: 0;
      max-inline-size: 100%;
      color: var(--dbm-color-text-muted);
      font: var(--mat-sys-body-large);
    }
    .illustration:empty,
    .action:empty {
      display: none;
    }
    .action {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: var(--dbm-space-2);
    }
  `,
})
export class EmptyState {
  /** Explicación de por qué está vacío y qué hacer, ya traducida. */
  readonly message = input.required<string>();
}
