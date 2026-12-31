import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  provideEnvironmentInitializer,
  type EnvironmentProviders,
} from '@angular/core';
import { MatIcon, MatIconRegistry } from '@angular/material/icon';
import type { MaterialSymbol } from '@material-symbols/font-400';

/**
 * Clases del juego de íconos (NC-010.1): la de la fuente Material Symbols Outlined (de `@material-symbols/font-400`,
 * cargada en la lista `styles` de angular.json) y la que le dice a `mat-icon` que dibuje el nombre como ligadura.
 */
const ICON_FONT_SET = 'material-symbols-outlined mat-ligature-font';

/**
 * Registra Material Symbols como juego de íconos por defecto de `mat-icon`.
 *
 * Porqué en el arranque: el registro de íconos es único en la app; se configura una vez en la composición
 * (`app.config.ts`) y no en cada átomo. Sin esto, `mat-icon` busca la fuente Material Icons, que la app no trae.
 *
 * @returns El proveedor para `providers` de la app o de una prueba.
 */
export function provideIcons(): EnvironmentProviders {
  return provideEnvironmentInitializer(() => {
    inject(MatIconRegistry).setDefaultFontSetClass(...ICON_FONT_SET.split(' '));
  });
}

/**
 * Átomo ícono (010 NC-010.1): un símbolo de Material Symbols sobre `mat-icon`.
 *
 * Contrato:
 * - `name` (obligatoria): nombre del símbolo, de la lista `MaterialSymbol` de `@material-symbols/font-400`. Un nombre mal
 *   escrito dibuja la palabra como texto. El compilador lo frena solo con `strictTemplates`, que `tsconfig.web.json` no
 *   activa.
 * - `label` (opcional): texto ya traducido. Sin él, el ícono es decorativo (`aria-hidden`) y lo que significa lo dice el
 *   texto de al lado. Con él, el ícono es una imagen con nombre (`role="img"` y `aria-label`).
 * Porqué existe sobre `mat-icon`: la ligadura se dibuja con `content: attr(fontIcon)`, que el lector de pantalla lee
 *   como palabra en inglés; el átomo garantiza que eso nunca pase, y tipa el nombre.
 * Agnóstico (FR-011): no conoce el dominio; el color es el del texto que lo rodea.
 */
@Component({
  selector: 'dbm-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIcon],
  host: {
    '[attr.role]': "labelled() ? 'img' : null",
    '[attr.aria-label]': 'labelled() ? label() : null',
    '[attr.aria-hidden]': "labelled() ? null : 'true'",
  },
  template: `<mat-icon aria-hidden="true" [fontIcon]="name()" />`,
  styles: `
    :host {
      display: inline-flex;
    }
  `,
})
export class Icon {
  /** Nombre del símbolo de Material Symbols. */
  readonly name = input.required<MaterialSymbol>();
  /** Nombre accesible, ya traducido. Vacío o ausente: decorativo. */
  readonly label = input<string>('');

  /** Si el ícono tiene nombre accesible (un texto que no es solo espacios). */
  protected readonly labelled = computed(() => this.label().trim() !== '');
}
