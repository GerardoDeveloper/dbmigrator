import { ChangeDetectionStrategy, Component, afterNextRender, inject, viewChild } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { Title } from '@angular/platform-browser';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { map, switchMap } from 'rxjs';

import { Button } from '../shared-ui/atoms/button/button';
import { ProblemMessage, type ProblemText } from '../shared-ui/molecules/problem-message/problem-message';
import { AppShell } from '../shared-ui/templates/app-shell/app-shell';
import { UnexpectedErrorNotice } from './errors/unexpected-error-notice';

// Clave del catálogo de cada texto del aviso de error inesperado.
const PROBLEM_KEYS: Readonly<Record<keyof ProblemText, string>> = {
  title: 'errors.unexpected.title',
  whatLabel: 'errors.labels.what',
  what: 'errors.unexpected.what',
  whyLabel: 'errors.labels.why',
  why: 'errors.unexpected.why',
  actionLabel: 'errors.labels.action',
  action: 'errors.unexpected.action',
};

/**
 * Componente raíz del renderer (`dbm-root`): el layout base de §27.3 con la navegación de hoy, el título y el aviso de
 * error inesperado.
 *
 * Es la composición de la app, no una página de feature. Conecta el estado del aviso (`UnexpectedErrorNotice`) y los
 * textos del catálogo con la plantilla `dbm-app-shell`. La navegación tiene solo «Inicio»; las vistas de cada feature van
 * en `features/<feature>/pages/`, no acá.
 *
 * Contrato: el aviso se ve solo si la raíz ya dibujó (`markRendered`, en `afterNextRender`). Antes, el manejador de
 * errores usa el aviso de arranque fallido (ver `AppErrorHandler`).
 */
@Component({
  selector: 'dbm-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslocoPipe, AppShell, ProblemMessage, Button],
  template: `
    <dbm-app-shell
      [skipLinkLabel]="'shell.skipToContent' | transloco"
      [navLabel]="'shell.nav' | transloco"
      [toggleLabel]="'shell.toggleNav' | transloco"
    >
      <span dbmShellTop class="brand">{{ 'app.title' | transloco }}</span>
      <ul dbmShellNav class="nav-list">
        <li>
          <a class="nav-link" href="/" aria-current="page">{{ 'nav.home' | transloco }}</a>
        </li>
      </ul>
      <div class="alerts" role="alert">
        @if (notice.visible() && problem(); as text) {
          <dbm-problem-message [text]="text">
            <dbm-button (pressed)="dismiss()">{{ 'errors.dismiss' | transloco }}</dbm-button>
          </dbm-problem-message>
        }
      </div>
      <h1>{{ 'app.title' | transloco }}</h1>
    </dbm-app-shell>
  `,
  styles: `
    .brand {
      font: var(--mat-sys-title-medium);
    }
    .nav-list {
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .nav-link {
      display: block;
      padding: var(--dbm-space-2) var(--dbm-space-3);
      border-radius: var(--dbm-radius);
      color: inherit;
    }
    /* La entrada actual se marca con peso y borde, no solo con color (§27.8). */
    .nav-link[aria-current='page'] {
      border-inline-start: var(--dbm-space-1) solid var(--dbm-color-primary);
      font-weight: var(--mat-sys-label-large-weight-prominent);
    }
    .alerts:not(:empty) {
      margin-block-end: var(--dbm-space-6);
    }
  `,
})
export class App {
  /** Estado del aviso de error inesperado. */
  protected readonly notice = inject(UnexpectedErrorNotice);

  private readonly shell = viewChild.required(AppShell);
  private readonly transloco = inject(TranslocoService);

  /**
   * Textos del aviso en el idioma activo, clave por clave.
   *
   * Porqué clave por clave y no `selectTranslateObject('errors')`: `translate` cae al idioma de respaldo (`es-AR`,
   * `missingHandler.useFallbackTranslation`) en cada clave que falta, mientras que el objeto de un idioma sin `errors`
   * llega como la clave suelta. Así, con cualquier idioma activo, el aviso tiene textos y se dibuja.
   * Es `undefined` hasta que el catálogo del idioma activo carga. Complejidad: O(1) por cambio de idioma.
   */
  protected readonly problem = toSignal(
    this.transloco.langChanges$.pipe(
      switchMap((lang) => this.transloco.load(lang)),
      map(() => this.translateProblem()),
    ),
  );

  /**
   * Fija el título de la ventana desde el catálogo y marca el primer dibujo de la raíz para el manejador de errores.
   *
   * Efectos: se suscribe al título del idioma activo; la suscripción se corta al destruir la raíz (`takeUntilDestroyed`).
   * Registra un `afterNextRender` que llama a `UnexpectedErrorNotice.markRendered()` una sola vez por instancia.
   */
  constructor() {
    const title = inject(Title);
    this.transloco
      .selectTranslate<string>('app.title')
      .pipe(takeUntilDestroyed())
      .subscribe((text) => {
        title.setTitle(text);
      });
    afterNextRender(() => {
      this.notice.markRendered();
    });
  }

  /**
   * Traduce los textos del aviso con el idioma activo; cada clave que falta sale del idioma de respaldo.
   *
   * @returns Los textos para `ProblemMessage`.
   */
  private translateProblem(): ProblemText {
    return {
      title: this.translate(PROBLEM_KEYS.title),
      whatLabel: this.translate(PROBLEM_KEYS.whatLabel),
      what: this.translate(PROBLEM_KEYS.what),
      whyLabel: this.translate(PROBLEM_KEYS.whyLabel),
      why: this.translate(PROBLEM_KEYS.why),
      actionLabel: this.translate(PROBLEM_KEYS.actionLabel),
      action: this.translate(PROBLEM_KEYS.action),
    };
  }

  /**
   * Traduce una clave con el idioma activo, o con el de respaldo si falta.
   *
   * @param key - Clave del catálogo.
   * @returns El texto.
   */
  private translate(key: string): string {
    return this.transloco.translate(key);
  }

  /**
   * Cierra el aviso y mueve el foco al contenido.
   *
   * Porqué: el botón «Cerrar aviso» que tenía el foco desaparece con el aviso; sin mover el foco, este quedaría en el
   * inicio del documento. Efectos: oculta el aviso y cambia el foco del DOM. Idempotente.
   */
  protected dismiss(): void {
    this.notice.dismiss();
    this.shell().focusContent();
  }
}
