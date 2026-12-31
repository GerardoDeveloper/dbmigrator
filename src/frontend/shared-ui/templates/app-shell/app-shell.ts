import { ChangeDetectionStrategy, Component, computed, input, model, viewChild, type ElementRef } from '@angular/core';

/**
 * Plantilla del layout base de §27.3: barra superior, barra lateral colapsable, contenido y barra de acciones fija.
 *
 * Contrato: todo el contenido llega por ranuras (`ng-content`) y los textos ya traducidos por entradas. No inyecta
 * stores ni servicios.
 * - `[dbmShellTop]`: barra superior (landmark `banner`).
 * - `[dbmShellNav]`: entradas de la barra lateral (dentro del landmark `navigation`).
 * - contenido sin selector: el cuerpo de la vista (dentro de `main`).
 * - `[dbmShellActions]`: barra de acciones fija al pie del contenido; sin nada proyectado queda con `display: none` (`:empty`).
 *
 * Una sola por documento: `contentId` es el destino del enlace «Saltar al contenido».
 */
@Component({
  selector: 'dbm-app-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a class="skip-link" [href]="'#' + contentId()">{{ skipLinkLabel() }}</a>
    <header class="top-bar"><ng-content select="[dbmShellTop]" /></header>
    <div class="body">
      <nav class="side-bar" [attr.aria-label]="navLabel()">
        <button
          type="button"
          class="toggle"
          [class.collapsed]="collapsed()"
          [attr.aria-expanded]="!collapsed()"
          [attr.aria-controls]="navContentId()"
          (click)="toggle()"
        >
          <span class="chevron" aria-hidden="true"></span>
          <span class="toggle-label">{{ toggleLabel() }}</span>
        </button>
        <div class="side-content" [id]="navContentId()" [hidden]="collapsed()">
          <ng-content select="[dbmShellNav]" />
        </div>
      </nav>
      <main #content class="content" tabindex="-1" [id]="contentId()">
        <div class="content-body"><ng-content /></div>
        <div class="action-bar"><ng-content select="[dbmShellActions]" /></div>
      </main>
    </div>
  `,
  styles: `
    :host {
      display: grid;
      grid-template-rows: auto minmax(0, 1fr);
      min-block-size: 100dvh;
    }
    /* Oculto a la vista hasta recibir el foco; sigue en el orden de Tab y para el lector de pantalla. */
    .skip-link {
      position: absolute;
      inset-block-start: var(--dbm-space-2);
      inset-inline-start: var(--dbm-space-2);
      padding: var(--dbm-space-2) var(--dbm-space-4);
      border-radius: var(--dbm-radius);
      background-color: var(--dbm-color-primary);
      color: var(--dbm-color-on-primary);
    }
    .skip-link:not(:focus) {
      clip-path: inset(50%);
      white-space: nowrap;
    }
    .top-bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--dbm-space-4);
      padding: var(--dbm-space-3) var(--dbm-space-6);
      border-block-end: thin solid var(--dbm-color-border);
    }
    .body {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
    }
    .side-bar {
      display: flex;
      flex-direction: column;
      gap: var(--dbm-space-3);
      padding: var(--dbm-space-3);
      border-inline-end: thin solid var(--dbm-color-border);
    }
    .toggle {
      display: inline-flex;
      align-items: center;
      gap: var(--dbm-space-2);
      min-block-size: var(--dbm-space-8);
      padding: var(--dbm-space-1) var(--dbm-space-3);
      border: thin solid var(--dbm-color-border);
      border-radius: var(--dbm-radius);
      background-color: transparent;
      color: inherit;
      font: var(--mat-sys-label-large);
      cursor: pointer;
    }
    /* La flecha dice hacia dónde va el menú al activarlo: el estado no depende del color (§27.8). */
    .chevron {
      font-size: var(--dbm-font-size-lg);
      line-height: 1;
    }
    .chevron::before {
      content: '\\2039';
    }
    .collapsed .chevron::before {
      content: '\\203A';
    }
    /* Colapsada queda solo la flecha: el texto sigue siendo el nombre accesible del botón. */
    .collapsed .toggle-label {
      position: absolute;
      clip-path: inset(50%);
      white-space: nowrap;
    }
    .content {
      display: flex;
      flex-direction: column;
      min-inline-size: 0;
      overflow-wrap: anywhere;
    }
    .content-body {
      flex: 1;
      padding: var(--dbm-space-6);
    }
    .action-bar {
      position: sticky;
      inset-block-end: 0;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--dbm-space-3);
      padding: var(--dbm-space-3) var(--dbm-space-6);
      border-block-start: thin solid var(--dbm-color-border);
      background-color: var(--dbm-color-background);
    }
    .action-bar:empty {
      display: none;
    }
  `,
})
export class AppShell {
  /** Texto del enlace «Saltar al contenido». */
  readonly skipLinkLabel = input.required<string>();
  /** Nombre accesible de la navegación principal. */
  readonly navLabel = input.required<string>();
  /** Texto del botón que muestra u oculta la barra lateral. */
  readonly toggleLabel = input.required<string>();
  /** `id` del `main`, destino del enlace «Saltar al contenido». */
  readonly contentId = input('dbm-main-content');
  /** Barra lateral colapsada. */
  readonly collapsed = model(false);

  /**
   * `id` del contenido de la barra lateral, que el botón de alternar declara en `aria-controls`.
   *
   * Se deriva de `contentId`: si ese `id` es único en el documento, este también lo es. Complejidad: O(1).
   */
  protected readonly navContentId = computed(() => `${this.contentId()}-nav`);

  private readonly content = viewChild.required<ElementRef<HTMLElement>>('content');

  /**
   * Pone el foco en el `main` del contenido. Sirve para cerrar un aviso que tenía el foco sin dejarlo en un elemento
   * que desaparece.
   *
   * Porqué se puede enfocar: el `main` tiene `tabindex="-1"`, así que acepta foco por código sin entrar en el orden de Tab.
   *
   * Efectos: cambia el foco del DOM. Errores: lanza si la vista todavía no existe (`viewChild.required`).
   */
  focusContent(): void {
    this.content().nativeElement.focus();
  }

  /**
   * Alterna la barra lateral entre desplegada y colapsada.
   *
   * Efectos: invierte `collapsed` (`model`), que el padre puede enlazar con `[(collapsed)]`. No es idempotente: cada
   * llamada invierte el estado. Lo dispara el botón «Menú» con su clic.
   */
  protected toggle(): void {
    this.collapsed.update((collapsed) => !collapsed);
  }
}
