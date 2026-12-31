import { ChangeDetectionStrategy, Component, afterNextRender, computed, inject, viewChild } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { Title } from '@angular/platform-browser';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';

import { Button } from '../shared-ui/atoms/button/button';
import { ProblemMessage, type ProblemText } from '../shared-ui/molecules/problem-message/problem-message';
import { AppShell } from '../shared-ui/templates/app-shell/app-shell';
import { UnexpectedErrorNotice } from './errors/unexpected-error-notice';

// Forma de `errors` en el catálogo: la paridad de claves entre idiomas la prueba catalog-parity.spec.ts.
interface ErrorTexts {
  readonly labels: { readonly what: string; readonly why: string; readonly action: string };
  readonly unexpected: { readonly title: string; readonly what: string; readonly why: string; readonly action: string };
}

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
  private readonly errorTexts = toSignal(inject(TranslocoService).selectTranslateObject<ErrorTexts>('errors'));

  /**
   * Textos del aviso en el idioma activo: los de `errors.unexpected` junto con los rótulos de `errors.labels`.
   *
   * Es `undefined` hasta que el catálogo de `errors` emite; mientras tanto la plantilla no dibuja el aviso.
   * Porqué un solo objeto: `ProblemMessage` recibe todos los textos juntos, ya traducidos.
   * Complejidad: O(1); se recalcula solo cuando cambian los textos del catálogo.
   */
  protected readonly problem = computed<ProblemText | undefined>(() => {
    const texts = this.errorTexts();
    if (texts === undefined) {
      return undefined;
    }
    const { labels, unexpected } = texts;
    return { ...unexpected, whatLabel: labels.what, whyLabel: labels.why, actionLabel: labels.action };
  });

  /**
   * Fija el título de la ventana desde el catálogo y marca el primer dibujo de la raíz para el manejador de errores.
   *
   * Efectos: se suscribe al título del idioma activo; la suscripción se corta al destruir la raíz (`takeUntilDestroyed`).
   * Registra un `afterNextRender` que llama a `UnexpectedErrorNotice.markRendered()` una sola vez por instancia.
   */
  constructor() {
    const title = inject(Title);
    inject(TranslocoService)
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
