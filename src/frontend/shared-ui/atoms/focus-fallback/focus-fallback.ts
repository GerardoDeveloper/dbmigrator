import { DestroyRef, Directive, ElementRef, inject, input } from '@angular/core';

/**
 * Directiva que no deja perder el foco cuando desaparece la parte que lo tenía (§27.8, WCAG 2.4.3).
 *
 * Contrato: se pone sobre una parte que puede desaparecer (`@if`) y recibe el elemento que toma el foco en ese caso
 * (`[dbmFocusFallback]="raiz"`, con `tabindex="-1"` si no es enfocable). Si la parte tenía el foco al destruirse, el foco
 * pasa a ese elemento; si el foco ya estaba en otro lado, no lo toca.
 *
 * Porqué se lleva la cuenta con `focusin`/`focusout` y no se mira `document.activeElement` al destruir: Angular puede
 * sacar el nodo del DOM antes de avisar la destrucción, y para entonces el foco ya cayó en `<body>`. Un `focusout` sin
 * `relatedTarget` (el foco no fue a ningún elemento: se quitó el nodo, se cambió de ventana) no cuenta como salida.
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

  /** La parte tuvo el foco y no se fue a otro elemento. */
  protected holdsFocus = false;

  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);

  /** Registra `restoreFocus` para cuando la parte se destruye. */
  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.restoreFocus();
    });
  }

  /**
   * Registra que el foco salió de la parte hacia otro elemento.
   *
   * @param event - El `focusout`; un `relatedTarget` nulo no se toma como salida.
   */
  protected onFocusOut(event: FocusEvent): void {
    if (event.relatedTarget !== null) {
      this.holdsFocus = false;
    }
  }

  /**
   * Al destruirse la parte, mueve el foco al elemento de respaldo si la parte lo tenía.
   *
   * Efectos: puede llamar a `focus()` del respaldo. Sirve tanto si el nodo todavía está en el DOM (el foco sigue adentro)
   * como si ya salió (el foco quedó en `<body>` o en ningún lado).
   */
  private restoreFocus(): void {
    const host = this.element.nativeElement;
    const active = host.ownerDocument.activeElement;
    const lost = active === null || active === host.ownerDocument.body || host.contains(active);
    if (this.holdsFocus && lost) {
      this.dbmFocusFallback().focus();
    }
  }
}
