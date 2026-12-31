import { Injectable, signal } from '@angular/core';

/**
 * Estado del aviso de error inesperado (001 T014): uno solo, visible o no. No guarda los errores: repetir `show()` no
 * apila avisos ni memoria, y con el aviso ya visible no cambia la señal (no agenda otro dibujo).
 */
@Injectable({ providedIn: 'root' })
export class UnexpectedErrorNotice {
  readonly #visible = signal(false);
  #rendered = false;

  /** Si el aviso está visible. */
  readonly visible = this.#visible.asReadonly();

  /** Si la raíz ya se dibujó una vez: antes de eso, el aviso de la raíz no se vería. */
  get rendered(): boolean {
    return this.#rendered;
  }

  /** La raíz avisa que terminó su primer dibujo. */
  markRendered(): void {
    this.#rendered = true;
  }

  /** Muestra el aviso. */
  show(): void {
    this.#visible.set(true);
  }

  /** Oculta el aviso. */
  dismiss(): void {
    this.#visible.set(false);
  }
}
