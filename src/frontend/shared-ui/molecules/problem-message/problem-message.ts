import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * Textos de un problema según el patrón de error de §27.4, ya traducidos por quien usa la molécula.
 *
 * `title` es el encabezado; cada `*Label` es el término de la lista y su par (`what`, `why`, `action`) es la descripción.
 */
export interface ProblemText {
  readonly title: string;
  readonly whatLabel: string;
  readonly what: string;
  readonly whyLabel: string;
  readonly why: string;
  readonly actionLabel: string;
  readonly action: string;
}

/**
 * Molécula que muestra un problema con «Qué pasó / Por qué puede ser / Qué hacer» (§27.4).
 *
 * Contrato: recibe los textos por la entrada `text` (obligatoria) y las acciones por `ng-content`, dentro de un bloque que
 * se oculta si está vacío. No tiene efectos, no guarda estado y es `OnPush`.
 *
 * Porqué no fija `role` ni nivel de encabezado: quien la usa decide si es un aviso (`role="alert"`, como en `App`) o un
 * mensaje en línea. El estado se lee en texto (título y tres partes), no solo en el color del borde (§27.8).
 */
@Component({
  selector: 'dbm-problem-message',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p class="title">{{ text().title }}</p>
    <dl class="parts">
      <dt>{{ text().whatLabel }}</dt>
      <dd>{{ text().what }}</dd>
      <dt>{{ text().whyLabel }}</dt>
      <dd>{{ text().why }}</dd>
      <dt>{{ text().actionLabel }}</dt>
      <dd>{{ text().action }}</dd>
    </dl>
    <div class="actions"><ng-content /></div>
  `,
  styles: `
    /* El estado no se comunica solo con color (§27.8): el título y las tres partes lo dicen en texto; el borde suma. */
    :host {
      display: block;
      padding: var(--dbm-space-4);
      border: thin solid var(--dbm-color-border);
      border-inline-start: var(--dbm-space-1) solid var(--dbm-color-danger);
      border-radius: var(--dbm-radius);
      overflow-wrap: anywhere;
    }
    .title {
      margin: 0 0 var(--dbm-space-3);
      font: var(--mat-sys-title-medium);
    }
    .parts {
      margin: 0;
    }
    dt {
      font: var(--mat-sys-label-large);
    }
    dd {
      margin: 0 0 var(--dbm-space-3);
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: var(--dbm-space-2);
    }
    .actions:empty {
      display: none;
    }
  `,
})
export class ProblemMessage {
  /** Textos del problema, ya traducidos. Obligatoria: sin ella no hay nada que mostrar. Cambiar el objeto redibuja todo. */
  readonly text = input.required<ProblemText>();
}
