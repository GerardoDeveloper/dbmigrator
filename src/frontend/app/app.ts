import { ChangeDetectionStrategy, Component } from '@angular/core';

/**
 * Componente raíz del renderer: la primera pantalla de DBMigrator, que por ahora muestra solo el nombre del producto.
 *
 * Contrato: no tiene entradas ni salidas. Se monta en el elemento `dbm-root` de `index.html`, y `main.ts` lo arranca.
 * El texto visible es fijo hasta que llegue i18n (010 T002), por eso no hay nada que traducir ni inyectar todavía.
 *
 * Porqué del `<main>` con un único `<h1>`: es el landmark y el encabezado que esperan la prueba web de Chromium
 * (`tests/e2e/web-shell.spec.ts`) y la prueba de componente de la raíz. Si la estructura cambia, esas dos pruebas
 * cambian con ella. Usa `OnPush`, que es la regla del renderer para todo componente.
 */
@Component({
  selector: 'dbm-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // El nombre del producto es el único texto visible hasta que llegue i18n (010 T002).
  template: `
    <main>
      <h1>DBMigrator</h1>
    </main>
  `,
})
export class App {}
