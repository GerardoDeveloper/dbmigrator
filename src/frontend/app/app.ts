import { ChangeDetectionStrategy, Component, afterNextRender, inject, viewChild } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { Title } from '@angular/platform-browser';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import catalog from '@shared/i18n/es-AR.json';
import { EMPTY, catchError, map, of, switchMap } from 'rxjs';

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
 * Textos del aviso de error inesperado en `es-AR`, tomados del catálogo importado de forma estática.
 *
 * Porqué estático: como el aviso de arranque fallido, no depende de que Transloco cargue nada. Se usa como valor inicial
 * de `problem` y cuando la carga de un idioma falla. Efectos: ninguno; es una constante de módulo.
 */
const STATIC_PROBLEM: ProblemText = {
  title: catalog.errors.unexpected.title,
  whatLabel: catalog.errors.labels.what,
  what: catalog.errors.unexpected.what,
  whyLabel: catalog.errors.labels.why,
  why: catalog.errors.unexpected.why,
  actionLabel: catalog.errors.labels.action,
  action: catalog.errors.unexpected.action,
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
        @if (notice.visible()) {
          <dbm-problem-message [text]="problem()">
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
   * Porqué clave por clave y no `selectTranslateObject('errors')`: `translate` cae al idioma de respaldo (`fallbackLang`
   * = `es-AR`, con `missingHandler.useFallbackTranslation`, en `provide-i18n.ts`) en cada clave que falta. Así, con
   * cualquier idioma activo, el aviso tiene textos y se dibuja. El motivo de no usar el objeto de `errors` lo da el
   * comportamiento de Transloco que se describe acá; ninguna prueba del repo lo fija.
   *
   * Contrato: siempre tiene textos. Antes de la primera carga, o si la carga de un idioma falla, vale `STATIC_PROBLEM`
   * (es-AR estático). Porqué: `toSignal` relanza al leerse si su observable falla, y el aviso de error no puede depender
   * de que cargue un catálogo. Complejidad: O(1) por cambio de idioma.
   */
  protected readonly problem = toSignal(
    this.transloco.langChanges$.pipe(
      switchMap((lang) =>
        this.transloco.load(lang).pipe(
          map(() => this.translateProblem()),
          catchError(() => of(STATIC_PROBLEM)),
        ),
      ),
    ),
    { initialValue: STATIC_PROBLEM },
  );

  /**
   * Fija el título de la ventana desde el catálogo y marca el primer dibujo de la raíz para el manejador de errores.
   *
   * Efectos: se suscribe al título del idioma activo (si su catálogo no carga, queda el anterior); la suscripción se
   * corta al destruir la raíz (`takeUntilDestroyed`).
   * Registra un `afterNextRender` que llama a `UnexpectedErrorNotice.markRendered()` una sola vez por instancia.
   */
  constructor() {
    const title = inject(Title);
    // Por idioma, como `problem`: si un catálogo no carga, queda el título anterior y el próximo idioma se sigue
    // atendiendo; un título viejo no justifica un error sin atrapar.
    this.transloco.langChanges$
      .pipe(
        switchMap((lang) =>
          this.transloco.load(lang).pipe(
            map(() => this.transloco.translate('app.title')),
            catchError(() => EMPTY),
          ),
        ),
        takeUntilDestroyed(),
      )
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
      title: this.transloco.translate(PROBLEM_KEYS.title),
      whatLabel: this.transloco.translate(PROBLEM_KEYS.whatLabel),
      what: this.transloco.translate(PROBLEM_KEYS.what),
      whyLabel: this.transloco.translate(PROBLEM_KEYS.whyLabel),
      why: this.transloco.translate(PROBLEM_KEYS.why),
      actionLabel: this.transloco.translate(PROBLEM_KEYS.actionLabel),
      action: this.transloco.translate(PROBLEM_KEYS.action),
    };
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
