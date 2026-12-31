import { ChangeDetectionStrategy, Component, signal } from '@angular/core';

import { Button } from '../shared-ui/atoms/button/button';
import { Icon } from '../shared-ui/atoms/icon/icon';
import { Skeleton } from '../shared-ui/atoms/skeleton/skeleton';
import { EmptyState } from '../shared-ui/molecules/empty-state/empty-state';
import { LoadingState } from '../shared-ui/molecules/loading-state/loading-state';
import { ProblemMessage } from '../shared-ui/molecules/problem-message/problem-message';
import { ErrorState } from '../shared-ui/organisms/error-state/error-state';
import { AppShell } from '../shared-ui/templates/app-shell/app-shell';
import { ChartDemo } from './chart-demo';
import { GALLERY_PROBLEM, GALLERY_TEXT, SHELL_TEXT } from './gallery-text';
import { StateFlow } from './state-flow';
import { TabsDemo } from './tabs-demo';

/** Una sección de la galería: su `id` es `gallery-<carpeta del componente en shared-ui>`. */
interface GallerySection {
  readonly id: string;
  readonly title: string;
}

// Una sección por carpeta de shared-ui, en orden de nivel. La prueba E2E (tests/e2e/gallery.spec.ts) exige una sección
// visible por cada carpeta; la de tooling (tests/unit/tooling/gallery.test.ts), que la galería importe cada componente.
const SECTIONS: readonly GallerySection[] = [
  { id: 'gallery-button', title: GALLERY_TEXT.sections.button },
  { id: 'gallery-icon', title: GALLERY_TEXT.sections.icon },
  { id: 'gallery-skeleton', title: GALLERY_TEXT.sections.skeleton },
  { id: 'gallery-focus-fallback', title: GALLERY_TEXT.sections.focusFallback },
  { id: 'gallery-problem-message', title: GALLERY_TEXT.sections.problemMessage },
  { id: 'gallery-empty-state', title: GALLERY_TEXT.sections.emptyState },
  { id: 'gallery-loading-state', title: GALLERY_TEXT.sections.loadingState },
  { id: 'gallery-error-state', title: GALLERY_TEXT.sections.errorState },
  { id: 'gallery-tabs', title: GALLERY_TEXT.sections.tabs },
  { id: 'gallery-chart', title: GALLERY_TEXT.sections.chart },
  { id: 'gallery-app-shell', title: GALLERY_TEXT.sections.appShell },
];

/**
 * Galería de componentes de shared-ui (010 T016, «Salida» de la Fase 2): cada componente en sus estados, sobre el tema
 * del sistema (claro u oscuro), para revisarlos en Chromium y con axe-core.
 *
 * Es solo de desarrollo y pruebas: tiene su propio `main.ts` y su configuración `gallery` en angular.json, y nada de la
 * app la importa. No es una página de feature: no conecta stores ni Facades; las salidas de los componentes solo
 * escriben un aviso en una región de estado, para que se vea que salieron.
 *
 * Contrato: hay una sección `id="gallery-<carpeta>"` por cada carpeta de `shared-ui/<nivel>/`. La prueba E2E falla si
 * falta una, así que un componente nuevo entra con su sección en la misma fusión. La sección `gallery-chart` es la
 * excepción: muestra `ChartDemo` (`gallery/chart-demo.ts`), que usa `app/charts/`, y no sale de una carpeta de
 * `shared-ui`. Cómo se corre y cómo se suma, en `src/frontend/README.md`.
 */
@Component({
  selector: 'dbm-gallery',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AppShell,
    Button,
    ChartDemo,
    EmptyState,
    ErrorState,
    Icon,
    LoadingState,
    ProblemMessage,
    Skeleton,
    StateFlow,
    TabsDemo,
  ],
  template: `
    <dbm-app-shell [skipLinkLabel]="shell.skipToContent" [navLabel]="text.nav" [toggleLabel]="shell.toggleNav">
      <span dbmShellTop class="brand">{{ text.title }}</span>
      <ul dbmShellNav class="nav-list">
        @for (section of sections; track section.id) {
          <li>
            <a class="nav-link" [href]="'#' + section.id">{{ section.title }}</a>
          </li>
        }
      </ul>
      <h1>{{ text.title }}</h1>
      <p>{{ text.intro }}</p>
      <p class="notice" role="status" data-testid="gallery-status">{{ status() }}</p>

      <section id="gallery-button" aria-labelledby="gallery-button-title">
        <h2 id="gallery-button-title">{{ text.sections.button }}</h2>
        <div class="row">
          <dbm-button variant="primary">{{ text.button.primary }}</dbm-button>
          <dbm-button>{{ text.button.secondary }}</dbm-button>
          <dbm-button disabled>{{ text.button.disabled }}</dbm-button>
        </div>
      </section>

      <section id="gallery-icon" aria-labelledby="gallery-icon-title">
        <h2 id="gallery-icon-title">{{ text.sections.icon }}</h2>
        <p>{{ text.icon.decorative }}</p>
        <ul class="row icon-list">
          <li><dbm-icon name="database" /> {{ text.icon.source }}</li>
          <li><dbm-icon name="arrow_forward" /> {{ text.icon.target }}</li>
        </ul>
        <p>{{ text.icon.labelled }} <dbm-icon name="warning" [label]="text.icon.warningLabel" /></p>
      </section>

      <section id="gallery-skeleton" aria-labelledby="gallery-skeleton-title">
        <h2 id="gallery-skeleton-title">{{ text.sections.skeleton }}</h2>
        <h3>{{ text.skeleton.one }}</h3>
        <dbm-skeleton />
        <h3>{{ text.skeleton.three }}</h3>
        <dbm-skeleton [lines]="3" />
      </section>

      <section id="gallery-focus-fallback" aria-labelledby="gallery-focus-fallback-title">
        <h2 id="gallery-focus-fallback-title">{{ text.sections.focusFallback }}</h2>
        <p>{{ text.focusFallback.intro }}</p>
        <dbm-gallery-state-flow />
      </section>

      <section id="gallery-problem-message" aria-labelledby="gallery-problem-message-title">
        <h2 id="gallery-problem-message-title">{{ text.sections.problemMessage }}</h2>
        <dbm-problem-message [text]="problem">
          <dbm-button>{{ text.problem.dismiss }}</dbm-button>
        </dbm-problem-message>
      </section>

      <section id="gallery-empty-state" aria-labelledby="gallery-empty-state-title">
        <h2 id="gallery-empty-state-title">{{ text.sections.emptyState }}</h2>
        <dbm-empty-state [message]="text.empty.message">
          <dbm-button dbmEmptyAction variant="primary">{{ text.empty.action }}</dbm-button>
        </dbm-empty-state>
      </section>

      <section id="gallery-loading-state" aria-labelledby="gallery-loading-state-title">
        <h2 id="gallery-loading-state-title">{{ text.sections.loadingState }}</h2>
        <dbm-loading-state
          [message]="text.loading.message"
          [cancelLabel]="text.loading.cancel"
          (cancelRequested)="status.set(text.loading.cancelled)"
        />
      </section>

      <section id="gallery-error-state" aria-labelledby="gallery-error-state-title">
        <h2 id="gallery-error-state-title">{{ text.sections.errorState }}</h2>
        <dbm-error-state
          [text]="problem"
          [retryLabel]="text.error.retry"
          [detail]="detail"
          (retry)="status.set(text.error.retried)"
          (copyDetail)="status.set(text.error.copied)"
        />
      </section>

      <section id="gallery-tabs" aria-labelledby="gallery-tabs-title">
        <h2 id="gallery-tabs-title">{{ text.sections.tabs }}</h2>
        <dbm-gallery-tabs-demo />
      </section>

      <section id="gallery-chart" aria-labelledby="gallery-chart-title">
        <h2 id="gallery-chart-title">{{ text.sections.chart }}</h2>
        <dbm-gallery-chart-demo />
      </section>

      <section id="gallery-app-shell" aria-labelledby="gallery-app-shell-title">
        <h2 id="gallery-app-shell-title">{{ text.sections.appShell }}</h2>
        <p>{{ text.appShell.intro }}</p>
      </section>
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
    section {
      margin-block-end: var(--dbm-space-6);
    }
    .row {
      display: flex;
      flex-wrap: wrap;
      gap: var(--dbm-space-2);
    }
    .icon-list {
      padding: 0;
      list-style: none;
    }
    .notice:empty {
      margin: 0;
    }
  `,
})
export class Gallery {
  /** Textos de la galería. */
  protected readonly text = GALLERY_TEXT;
  /** Textos del layout base. */
  protected readonly shell = SHELL_TEXT;
  /** Entradas de la navegación, una por sección. */
  protected readonly sections = SECTIONS;
  /** Problema de ejemplo. */
  protected readonly problem = GALLERY_PROBLEM;
  /** Detalle técnico de ejemplo del estado de error. */
  protected readonly detail = {
    label: GALLERY_TEXT.error.detailLabel,
    copyLabel: GALLERY_TEXT.error.copy,
    text: GALLERY_TEXT.error.detail,
  };
  /** Última salida que emitió un componente, como texto para la región de estado. */
  protected readonly status = signal('');
}
