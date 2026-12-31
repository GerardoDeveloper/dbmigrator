// Servicio de atajos de teclado (010 FR-012, T018): registro, ámbitos y despacho sobre el catálogo único.
import { DOCUMENT, DestroyRef, Injectable, InjectionToken, inject } from '@angular/core';

import { eventComboKey, indexShortcuts, type Shortcut } from './key-combo';
import { SHORTCUTS } from './shortcuts';

/**
 * Manejador de un atajo. Devuelve `true` si actuó; con `false` la tecla sigue su curso sin `preventDefault` (por
 * ejemplo, `Ctrl+5` en un grupo de tres pestañas).
 */
export type ShortcutHandler = () => boolean;

/**
 * Catálogo que usa el servicio. Por defecto, `SHORTCUTS`; 009 T011 le suma la parada de emergencia (ámbito global).
 */
export const SHORTCUT_CATALOG = new InjectionToken<readonly Shortcut[]>('SHORTCUT_CATALOG', {
  providedIn: 'root',
  factory: () => SHORTCUTS,
});

// Un diálogo modal abierto: lo marcan así CDK Dialog y MatDialog (WAI-ARIA Dialog).
const OPEN_MODAL = '[aria-modal="true"]';

/**
 * Despacha los `keydown` del documento a los manejadores registrados para cada atajo del catálogo.
 *
 * Reglas (FR-012): la combinación es exacta y por `code`, y `AltGr` nunca coincide (`eventComboKey`); un atajo de la
 * página no actúa con un modal abierto ni durante `isComposing`, uno global sí; `preventDefault` solo cuando un
 * manejador actuó, así una tecla sin manejador no se pierde. Escucha en la fase de captura para que un componente que
 * corta la propagación no le quite la parada de emergencia.
 *
 * Patrón: ninguno más que el registro con baja automática; una sola instancia en el inyector raíz, sin estado estático.
 */
@Injectable({ providedIn: 'root' })
export class KeyboardShortcuts {
  private readonly document = inject(DOCUMENT);
  private readonly index = indexShortcuts(inject(SHORTCUT_CATALOG));
  private readonly ids = new Set([...this.index.values()].map((shortcut) => shortcut.id));
  // Pila de manejadores por atajo: actúa el último registrado (el de la vista más reciente).
  private readonly handlers = new Map<string, ShortcutHandler[]>();

  constructor() {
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
   * @param owner - `DestroyRef` de quien registra: al destruirse, el registro se da de baja solo.
   * @returns La baja; llamarla más de una vez no hace nada.
   * @throws {RangeError} Si el catálogo no tiene ese atajo.
   * Complejidad: O(1) al registrar; la baja es O(h); h = manejadores del mismo atajo.
   */
  register(id: string, handler: ShortcutHandler, owner: DestroyRef): () => void {
    if (!this.ids.has(id)) {
      throw new RangeError(`El atajo ${id} no está en el catálogo`);
    }
    const stack = this.handlers.get(id) ?? [];
    this.handlers.set(id, stack);
    stack.push(handler);
    let registered = true;
    const unregister = (): void => {
      if (registered) {
        registered = false;
        stack.splice(stack.lastIndexOf(handler), 1);
      }
    };
    const stopWatching = owner.onDestroy(unregister);
    return () => {
      stopWatching();
      unregister();
    };
  }

  /**
   * Busca el atajo del evento y, si su ámbito lo permite y tiene manejador, lo corre.
   *
   * @param event - El `keydown`.
   * Efectos: el manejador y, si actuó, `preventDefault`. Complejidad: O(1) para una tecla que no es atajo; con un
   * atajo de la página, O(d) por la búsqueda del modal; d = nodos del documento.
   */
  private dispatch(event: KeyboardEvent): void {
    const key = eventComboKey(event);
    const shortcut = key === null ? undefined : this.index.get(key);
    if (shortcut === undefined || !this.inScope(shortcut, event)) {
      return;
    }
    const handler = this.handlers.get(shortcut.id)?.at(-1);
    if (handler?.() === true) {
      event.preventDefault();
    }
  }

  /**
   * Si el ámbito del atajo le permite actuar ahora.
   *
   * @param shortcut - El atajo.
   * @param event - El `keydown`.
   * @returns `true` para un atajo global; para uno de la página, solo sin composición IME y sin modal abierto.
   */
  private inScope(shortcut: Shortcut, event: KeyboardEvent): boolean {
    return shortcut.scope === 'global' || (!event.isComposing && this.document.querySelector(OPEN_MODAL) === null);
  }
}
