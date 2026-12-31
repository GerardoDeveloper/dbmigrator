import { ChangeDetectionStrategy, Component, computed, input, numberAttribute } from '@angular/core';

/**
 * Tope de líneas: más de las que entran en la ventana mínima (700 px de alto, una línea cada 20 px) no cambia la forma y
 * solo gasta nodos. Un valor desmedido por error no crea millones de elementos.
 */
export const SKELETON_MAX_LINES = 50;

/**
 * Normaliza la cantidad de líneas pedida: entera, entre 1 y `SKELETON_MAX_LINES`; lo que no es un número finito vale 1.
 *
 * @param value - Cantidad pedida.
 * @returns La cantidad que se dibuja.
 */
function lineCount(value: number): number {
  return Number.isFinite(value) ? Math.min(Math.max(Math.trunc(value), 1), SKELETON_MAX_LINES) : 1;
}

/**
 * Átomo skeleton (§27.4, «Cargando»): bloques grises con la forma del contenido que está por llegar.
 *
 * Contrato: la entrada `lines` (por defecto 1) dice cuántas líneas de texto imita; con más de una, la última es más
 * corta, como el final de un párrafo. Es decorativo (`aria-hidden`): qué se está cargando lo dice el texto de
 * `dbm-loading-state`. El color llega a 3:1 sobre el fondo (token `--dbm-color-skeleton`, theme.spec.ts).
 * La pulsación solo corre con `prefers-reduced-motion: no-preference` (§27.8).
 */
@Component({
  selector: 'dbm-skeleton',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true' },
  template: `
    @for (line of rows(); track line) {
      <span class="line"></span>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--dbm-space-2);
    }
    .line {
      display: block;
      block-size: var(--dbm-space-3);
      border-radius: var(--dbm-radius);
      background-color: var(--dbm-color-skeleton);
    }
    .line:last-child:not(:first-child) {
      inline-size: 60%;
    }
    @media (prefers-reduced-motion: no-preference) {
      .line {
        animation: dbm-skeleton-pulse 1.5s ease-in-out infinite alternate;
      }
    }
    /* Con colores forzados el fondo no se pinta: el borde de color de sistema deja ver la forma. */
    @media (forced-colors: active) {
      .line {
        border: thin solid CanvasText;
      }
    }
    /* Pulsa hacia un tono de más contraste, nunca de menos: el bloque no baja de 3:1 en ningún momento. */
    @keyframes dbm-skeleton-pulse {
      to {
        background-color: var(--dbm-color-text-muted);
      }
    }
  `,
})
export class Skeleton {
  /** Líneas de texto que imita. Se normaliza a un entero entre 1 y `SKELETON_MAX_LINES`. */
  readonly lines = input(1, { transform: numberAttribute });

  /** Índices de las líneas a dibujar. Complejidad: O(l) en tiempo y memoria; l = líneas, con tope fijo. */
  protected readonly rows = computed(() => Array.from({ length: lineCount(this.lines()) }, (_, index) => index));
}
