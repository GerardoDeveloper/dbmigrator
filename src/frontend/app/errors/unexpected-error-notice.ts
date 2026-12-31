import { Injectable, signal } from '@angular/core';

/**
 * Estado del aviso de error inesperado de la raíz (001 T014): uno solo, visible o no.
 *
 * Contrato: `show()` pone `visible` en `true` y `dismiss()` lo pone en `false`. No guarda los errores: repetir `show()`
 * no apila avisos ni crece en memoria, y con el aviso ya visible la señal no cambia, así que no agenda otro dibujo.
 *
 * Porqué existe `rendered`: el aviso vive en la raíz, y antes del primer dibujo no se vería. `AppErrorHandler` lo mira
 * para elegir entre este aviso y el de arranque fallido.
 */
@Injectable({ providedIn: 'root' })
export class UnexpectedErrorNotice {
  readonly #visible = signal(false);
  #rendered = false;

  /** Señal de solo lectura: si el aviso está visible. La lee la plantilla de `App`. */
  readonly visible = this.#visible.asReadonly();

  /**
   * Si la raíz ya terminó su primer dibujo. Sin efectos.
   *
   * @returns `true` desde `markRendered()`; `false` antes.
   */
  get rendered(): boolean {
    return this.#rendered;
  }

  /**
   * La raíz avisa que terminó su primer dibujo. Lo llama `App` en `afterNextRender`. Es idempotente y no vuelve a `false`.
   */
  markRendered(): void {
    this.#rendered = true;
  }

  /**
   * Muestra el aviso. Idempotente: con el aviso ya visible no cambia la señal.
   */
  show(): void {
    this.#visible.set(true);
  }

  /**
   * Oculta el aviso. Idempotente. No mueve el foco: quien lo cierra decide a dónde va (ver `App.dismiss`).
   */
  dismiss(): void {
    this.#visible.set(false);
  }
}
