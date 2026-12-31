import { DestroyRef, Directive, ElementRef, inject, input } from '@angular/core';

/**
 * Directiva que no deja perder el foco cuando desaparece la parte que lo tenía (§27.8, WCAG 2.4.3).
 *
 * Contrato: se pone sobre una parte que puede desaparecer (`@if`) y recibe el elemento que toma el foco en ese caso
 * (`[dbmFocusFallback]="raiz"`, con `tabindex="-1"` si no es enfocable). Si la parte tenía el foco al destruirse, el foco
 * pasa a ese elemento sin desplazar la vista; si el foco ya estaba en otro lado, no lo toca.
 *
 * Porqué se decide en una microtarea después de cada `focusout`: la parte deja de tener el foco cuando, terminado el
 * turno, el foco ya no está adentro. Medido en Chromium, quitar el nodo con foco dispara un `focusout` durante la remoción
 * (`activeElement` ya en `<body>`), y Angular destruye la parte en ese mismo turno, antes de la microtarea: el respaldo
 * todavía ve que la parte tenía el foco. Al cambiar de ventana el `focusout` deja `activeElement` adentro, así que la parte
 * lo sigue teniendo.
 */
@Directive({
  selector: '[dbmFocusFallback]',
  host: {
    '(focusin)': 'onFocusIn()',
    '(focusout)': 'onFocusOut()',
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
   * Marca que la parte tiene el foco.
   *
   * Porqué no mira el destino: `focusin` solo llega cuando el foco entra en la parte, así que alcanza con registrarlo.
   * Quién decide que el foco salió es `onFocusOut`.
   *
   * Efectos: pone `holdsFocus` en `true`. No toca el DOM ni mueve el foco.
   */
  protected onFocusIn(): void {
    this.holdsFocus = true;
  }

  /**
   * Después del `focusout`, decide si el foco salió de la parte.
   *
   * Porqué diferido: la remoción del nodo con foco dispara un `focusout` antes de que Angular destruya la parte. Si
   * `holdsFocus` se actualizara en ese mismo turno, pasaría a `false` antes de que `restoreFocus` lo lea y el foco se
   * perdería en `<body>`. Por eso la decisión va a una microtarea (ver la doc de la clase).
   *
   * Efectos: encola una microtarea que actualiza `holdsFocus` según `activeElement`. Si la parte se destruye en el mismo
   * turno, `restoreFocus` corre antes que la microtarea y todavía ve el valor de `focusin`.
   */
  protected onFocusOut(): void {
    queueMicrotask(() => {
      const host = this.element.nativeElement;
      this.holdsFocus = host.contains(host.ownerDocument.activeElement);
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
