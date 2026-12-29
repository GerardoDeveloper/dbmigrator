import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Title } from '@angular/platform-browser';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';

/**
 * Componente raíz del renderer: la primera pantalla de DBMigrator, que por ahora muestra solo el nombre del producto.
 *
 * Contrato: no tiene entradas ni salidas. Se monta en el elemento `dbm-root` de `index.html`, y `main.ts` lo arranca
 * con `appConfig`. El texto visible y el título de la ventana salen del catálogo de i18n (`app.title`, 010 T002).
 *
 * Porqué del `<main>` con un único `<h1>`: es el landmark y el encabezado que esperan la prueba web de Chromium
 * (`tests/e2e/web-shell.spec.ts`) y la prueba de componente de la raíz. Si la estructura cambia, esas dos pruebas
 * cambian con ella. Usa `OnPush`, que es la regla del renderer para todo componente.
 */
@Component({
  selector: 'dbm-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslocoPipe],
  template: `
    <main>
      <h1>{{ 'app.title' | transloco }}</h1>
    </main>
  `,
})
export class App {
  /**
   * Mantiene el título de la ventana igual al texto de `app.title` en el idioma activo.
   *
   * Contrato: no recibe parámetros y solo puede correr en el contexto de inyección de Angular (la construcción del
   * componente), porque usa `inject` para `Title` y `TranslocoService`.
   * Efectos: se suscribe a `selectTranslate('app.title')` y fija el título de `document` cada vez que el texto cambia
   * (al cargar el catálogo o al cambiar de idioma). La suscripción se corta sola al destruirse el componente.
   * Porqué: el título sale del catálogo y no de un `<title>` fijo, para que la ventana y la pantalla digan lo mismo
   * en cualquier idioma.
   */
  constructor() {
    // El título de la ventana sigue al idioma activo, igual que el texto de la pantalla.
    const title = inject(Title);
    inject(TranslocoService)
      .selectTranslate<string>('app.title')
      .pipe(takeUntilDestroyed())
      .subscribe((text) => {
        title.setTitle(text);
      });
  }
}
