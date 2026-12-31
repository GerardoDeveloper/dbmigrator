import { DestroyRef, Directive, ElementRef, inject, input } from '@angular/core';

/**
 * Directiva que no deja perder el foco cuando desaparece la parte que lo tenía (§27.8, WCAG 2.4.3).
 *
 * Contrato: se pone sobre una parte que puede desaparecer (`@if`) y recibe el elemento que toma el foco en ese caso
 * (`[dbmFocusFallback]="raiz"`, con `tabindex="-1"` si no es enfocable). Si la parte tenía el foco al destruirse, el foco
 * pasa a ese elemento sin desplazar la vista; si el foco ya estaba en otro lado, no lo toca.
 *
 * Porqué se decide en una microtarea después de cada `focusout`: la parte deja de tener el foco cuando el foco ya no
 * está adentro y el nodo que lo perdió sigue en el documento. Medido en Chromium, quitar el nodo con foco dispara un
 * `focusout` durante la remoción (nodo todavía conectado, `activeElement` en `<body>`), igual que un clic en una zona no
 * enfocable; recién después de la remoción el nodo aparece desconectado. Al cambiar de ventana el `focusout` deja
 * `activeElement` adentro, así que la parte lo sigue teniendo.
 */
@Directive({
  selector: '[dbmFocusFallback]',
  host: {
    '(focusin)': 'holdsFocus = true',
    '(focusout)': 'onFocusOut($event)',
  },
})
export class FocusFallback {
  /** Elemento que recibe el foco si esta parte desaparece con el foco adentro. */
  readonly dbmFocusFallback = input.required<HTMLElement>();

  /** La parte tiene el foco, o lo tenía cuando se quitó su nodo. */
  protected holdsFocus = false;

  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);

  /** Registra `restoreFocus` para cuando la parte se destruye. */
  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.restoreFocus();
    });
  }

  /**
   * Después del `focusout`, decide si el foco salió de la parte o si se quitó el nodo que lo tenía.
   *
   * @param event - El `focusout`; su `target` es el nodo que perdió el foco.
   * Efectos: encola una microtarea que actualiza `holdsFocus`.
   */
  protected onFocusOut(event: FocusEvent): void {
    const lostBy = event.target instanceof Node ? event.target : this.element.nativeElement;
    queueMicrotask(() => {
      const host = this.element.nativeElement;
      this.holdsFocus = host.contains(host.ownerDocument.activeElement) || !lostBy.isConnected;
    });
  }

  /**
   * Al destruirse la parte, mueve el foco al elemento de respaldo si la parte lo tenía.
   *
   * Efectos: puede llamar a `focus({ preventScroll: true })` del respaldo. Sirve tanto si el nodo todavía está en el DOM
   * (el foco sigue adentro) como si ya salió (el foco quedó en `<body>` o en ningún lado).
   */
  private restoreFocus(): void {
    const host = this.element.nativeElement;
    const active = host.ownerDocument.activeElement;
    const lost = active === null || active === host.ownerDocument.body || host.contains(active);
    if (this.holdsFocus && lost) {
      this.dbmFocusFallback().focus({ preventScroll: true });
    }
  }
}
