import { ChangeDetectionStrategy, Component, booleanAttribute, computed, input, output } from '@angular/core';
import { MatButton, type MatButtonAppearance } from '@angular/material/button';

/**
 * Variante del botón (§27.2): `primary` es la acción principal de la vista (una sola por vista) y `secondary` el resto.
 */
export type ButtonVariant = 'primary' | 'secondary';

// Variante → apariencia del botón de Material: relleno con `primary` para la principal, contorno para las demás.
const APPEARANCES: Readonly<Record<ButtonVariant, MatButtonAppearance>> = {
  primary: 'filled',
  secondary: 'outlined',
};

/**
 * Átomo botón de DBMigrator (010 T004, §27.2), sobre el botón de Angular Material.
 *
 * Contrato:
 * - Entradas: `variant` (por defecto `secondary`) y `disabled`. El texto llega por `ng-content` y tiene que ser verbo
 *   más objeto («Probar conexión»), ya traducido por quien lo usa.
 * - Salida: `pressed`, cuando se activa con el mouse, Enter o Espacio. Deshabilitado no emite.
 * - Siempre es `type="button"`: nunca envía un formulario, así Enter dentro de un campo no lo dispara (§27.2).
 * - Deshabilitado sigue en el orden de Tab con `aria-disabled` (`disabledInteractive` de Material): el teclado llega a
 *   él y puede leer por qué no está disponible (§27.4, «Deshabilitado»).
 * Agnóstico (FR-011): no inyecta nada y no conoce el dominio.
 */
@Component({
  selector: 'dbm-button',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButton],
  template: `
    <button
      type="button"
      class="dbm-button"
      [matButton]="appearance()"
      [disabled]="disabled()"
      disabledInteractive
      (click)="activate()"
    >
      <ng-content />
    </button>
  `,
  styles: `
    :host {
      display: inline-block;
    }
    /* §27.2: bordes de 6 px en lugar de la píldora de Material. */
    .dbm-button {
      --mat-button-filled-container-shape: var(--dbm-radius);
      --mat-button-outlined-container-shape: var(--dbm-radius);
    }
  `,
})
export class Button {
  /** Variante visual. */
  readonly variant = input<ButtonVariant>('secondary');
  /** Deshabilitado: no emite `pressed`. */
  readonly disabled = input(false, { transform: booleanAttribute });
  /** Se emite al activar el botón habilitado. */
  readonly pressed = output();

  /** Apariencia de Material que corresponde a la variante. */
  protected readonly appearance = computed(() => APPEARANCES[this.variant()]);

  /**
   * Emite `pressed` si el botón está habilitado.
   *
   * Porqué se filtra acá: con `disabledInteractive` el clic llega al botón deshabilitado (para que el teclado y el lector
   * de pantalla lleguen a él), así que el átomo descarta el evento antes de emitirlo.
   * Efectos: emite la salida `pressed`; no hace nada si `disabled` está activo.
   */
  protected activate(): void {
    if (!this.disabled()) {
      this.pressed.emit();
    }
  }
}
