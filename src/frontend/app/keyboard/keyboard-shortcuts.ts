// Servicio de atajos de teclado (010 FR-012, T018): registro, ámbitos y despacho sobre el catálogo único.
import { DOCUMENT, DestroyRef, Injectable, InjectionToken, inject } from '@angular/core';

import { eventComboKey, indexShortcuts, type Shortcut } from './key-combo';
import { SHORTCUTS } from './shortcuts';

/**
 * Manejador de un atajo. Recibe el diálogo modal que acota la tecla (`null` sin modal abierto o para un atajo global)
 * y devuelve `true` si actuó; con `false` la tecla sigue su curso sin `preventDefault` (por ejemplo, `Ctrl+5` en un
 * grupo de tres pestañas).
 */
export type ShortcutHandler = (modal: Element | null) => boolean;

/** Quién registra un manejador: su `DestroyRef` y su elemento. */
export interface ShortcutRegistration {
  /** Al destruirse, el registro se da de baja solo. */
  readonly owner: DestroyRef;
  /**
   * Dónde vive quien registra. Con un modal abierto, un atajo de la página solo vale si este elemento está adentro.
   * Es obligatorio para que olvidarlo no deje, sin aviso, un atajo que enmudece con cualquier diálogo abierto.
   */
  readonly element: Element;
}

/**
 * Catálogo que usa el servicio. Por defecto, `SHORTCUTS`; 009 T011 le suma la parada de emergencia (ámbito global).
 */
export const SHORTCUT_CATALOG = new InjectionToken<readonly Shortcut[]>('SHORTCUT_CATALOG', {
  providedIn: 'root',
  /**
   * Entrega el catálogo por defecto de la app cuando nadie provee el token.
   *
   * Porqué un `factory` y no un valor fijo: con `providedIn: 'root'` el token resuelve sin configuración, y un proveedor
   * de la app (009 T011, parada de emergencia) puede reemplazarlo por un catálogo que suma atajos sin tocar este archivo.
   *
   * @returns El catálogo `SHORTCUTS`, el mismo objeto en cada llamada. No lanza.
   */
  factory: () => SHORTCUTS,
});

/**
 * Selector CSS de un diálogo modal: el contenedor de CDK Dialog o de MatDialog, o cualquier elemento con
 * `aria-modal="true"`. Un `<dialog>` nativo no se detecta; el proyecto no lo usa.
 *
 * Porqué buscar el contenedor y no solo `aria-modal`: en `@angular/cdk` y `@angular/material` 22 `ariaModal` vale `false`
 * por defecto (lo apagan a propósito, porque interfiere con otros overlays), así que `aria-modal` solo no ve los
 * diálogos reales. Los paneles de `mat-select` y `mat-menu` no usan esos contenedores y no cuentan como modal.
 */
const MODAL = 'cdk-dialog-container, mat-dialog-container, [aria-modal="true"]';

// Un registro vivo. Es un objeto propio por alta, así la baja quita ese y no otra aparición del mismo manejador.
interface Entry {
  readonly handler: ShortcutHandler;
  readonly element: Element;
}

/**
 * Despacha los `keydown` del documento a los manejadores registrados para cada atajo del catálogo.
 *
 * Reglas (FR-012): la combinación es exacta y por `code`, y `AltGr` nunca coincide (`eventComboKey`); un atajo de la
 * página no actúa durante `isComposing` y, con un modal abierto, solo actúan los registrados dentro del modal de más
 * arriba (los del propio diálogo); uno global actúa siempre. Una tecla mantenida (`repeat`) solo repite los atajos
 * `repeatable`; en los demás se captura sin actuar, así «Siguiente» no saltea pasos. `preventDefault` solo cuando hay
 * manejador, así una tecla sin manejador no se pierde. Escucha en la fase de captura para que un componente que corta
 * la propagación no le quite la parada de emergencia.
 *
 * Patrón: ninguno más que el registro con baja automática; una sola instancia en el inyector raíz, sin estado estático.
 */
@Injectable({ providedIn: 'root' })
export class KeyboardShortcuts {
  private readonly document = inject(DOCUMENT);
  private readonly index = indexShortcuts(inject(SHORTCUT_CATALOG));
  private readonly ids = new Set([...this.index.values()].map((shortcut) => shortcut.id));
  // Pila de registros por atajo: actúa el último que su ámbito permite (el de la vista más reciente).
  private readonly entries = new Map<string, Entry[]>();

  /**
   * Engancha la escucha de `keydown` en la fase de captura del documento y la quita al destruirse el servicio.
   *
   * Porqué la fase de captura: un componente que corta la propagación en su elemento no le puede quitar a la parada
   * de emergencia (FR-012, H-06).
   *
   * Efectos: un `addEventListener` sobre `document`, que `onDestroy` libera. Complejidad: O(1).
   */
  constructor() {
    /**
     * Pasa cada `keydown` del documento a `dispatch`.
     *
     * Porqué la misma referencia en el alta y en la baja: `removeEventListener` solo quita la función que se agregó.
     *
     * @param event - El `keydown`.
     */
    const listener = (event: KeyboardEvent): void => {
      this.dispatch(event);
    };
    this.document.addEventListener('keydown', listener, true);
    inject(DestroyRef).onDestroy(() => {
      this.document.removeEventListener('keydown', listener, true);
    });
  }

  /**
   * Registra el manejador de un atajo hasta que se destruya su dueño o se llame a la función devuelta.
   *
   * @param id - Identificador del atajo en el catálogo.
   * @param handler - Qué hace; tapa a los registrados antes hasta darse de baja.
   * @param registration - Dueño y elemento de quien registra.
   * @returns La baja; llamarla más de una vez no hace nada.
   * @throws {RangeError} Si el catálogo no tiene ese atajo.
   * @throws Lo que lance `onDestroy` si el dueño ya está destruido; en ese caso no queda nada registrado.
   * Complejidad: O(1) al registrar; la baja es O(h); h = registros del mismo atajo.
   */
  register(id: string, handler: ShortcutHandler, registration: ShortcutRegistration): () => void {
    if (!this.ids.has(id)) {
      throw new RangeError(`El atajo ${id} no está en el catálogo`);
    }
    const stack = this.entries.get(id) ?? [];
    const entry: Entry = { handler, element: registration.element };
    let registered = true;
    /**
     * Quita este registro de la pila. Es idempotente: una segunda llamada no toca la pila.
     *
     * Porqué se busca la posición al momento de quitarlo: otros registros del mismo atajo pueden haberse dado de baja
     * antes y haber movido los demás. `registered` evita quitar dos veces, así que `indexOf` siempre encuentra el
     * registro.
     *
     * Complejidad: O(h); h = registros del mismo atajo.
     */
    const unregister = (): void => {
      if (registered) {
        registered = false;
        stack.splice(stack.indexOf(entry), 1);
      }
    };
    // Primero el aviso de baja: con un dueño ya destruido lanza antes del alta y no queda un manejador sin dueño.
    const stopWatching = registration.owner.onDestroy(unregister);
    this.entries.set(id, stack);
    stack.push(entry);
    return () => {
      stopWatching();
      unregister();
    };
  }

  /**
   * Busca el atajo del evento y, si su ámbito le da un registro, lo corre.
   *
   * @param event - El `keydown`.
   * Efectos: el manejador y, si actuó o la tecla repetida tiene manejador, `preventDefault`. Complejidad: O(1) para
   * una tecla que no es atajo; con uno de la página, O(d + h); d = nodos del documento (búsqueda del modal), h =
   * registros del atajo.
   */
  private dispatch(event: KeyboardEvent): void {
    const key = eventComboKey(event);
    const shortcut = key === null ? undefined : this.index.get(key);
    if (shortcut === undefined || (shortcut.scope === 'page' && event.isComposing)) {
      return;
    }
    const modal = shortcut.scope === 'page' ? this.topModal() : null;
    const entry = this.eligible(shortcut.id, modal);
    if (entry === undefined) {
      return;
    }
    if ((event.repeat && shortcut.repeatable !== true) || entry.handler(modal)) {
      event.preventDefault();
    }
  }

  /**
   * El registro más reciente que puede actuar con el modal dado.
   *
   * @param id - Atajo.
   * @param modal - Modal de más arriba, o `null`.
   * @returns Sin modal, el último registro; con modal, el último cuyo elemento está dentro del modal.
   * Complejidad: O(h·p); h = registros del atajo, p = profundidad del DOM (por `contains`).
   */
  private eligible(id: string, modal: Element | null): Entry | undefined {
    const stack = this.entries.get(id) ?? [];
    for (let i = stack.length - 1; i >= 0; i -= 1) {
      const entry = stack[i];
      if (entry !== undefined && (modal === null || modal.contains(entry.element))) {
        return entry;
      }
    }
    return undefined;
  }

  /**
   * El diálogo modal abierto de más arriba: el último visible en orden del documento (CDK apila los diálogos al final
   * de su contenedor, y uno anidado va después del que lo contiene).
   *
   * @returns El modal, o `null` si no hay ninguno visible.
   * Complejidad: O(d + m·p); d = nodos del documento, m = modales en el DOM, p = profundidad del DOM.
   */
  private topModal(): Element | null {
    const modals = this.document.querySelectorAll(MODAL);
    for (let i = modals.length - 1; i >= 0; i -= 1) {
      const modal = modals.item(i);
      if (isShown(modal)) {
        return modal;
      }
    }
    return null;
  }
}

/**
 * Si un elemento se dibuja: ni él ni un ancestro tienen `display: none` (lo que da `hidden` o una regla de CSS).
 *
 * Porqué no `checkVisibility()`: hace lo mismo, pero jsdom no la tiene; `getComputedStyle` existe en los dos.
 *
 * @param element - El elemento.
 * @returns `false` si un diálogo quedó en el DOM pero oculto.
 * Complejidad: O(p); p = profundidad del elemento.
 */
function isShown(element: Element): boolean {
  const view = element.ownerDocument.defaultView;
  for (let node: Element | null = element; node !== null; node = node.parentElement) {
    if (view?.getComputedStyle(node).display === 'none') {
      return false;
    }
  }
  return true;
}
