// Orden de recorrido de dbm-tabs (010 FR-013, WAI-ARIA Tabs): a qué pestaña lleva cada tecla de la lista. Funciones
// puras sobre la lista en vivo, sin estado, para que el organismo solo decida cuándo moverse y no cómo.

/** Hacia dónde va el foco en la lista de pestañas. */
export type TabMove = 'next' | 'previous' | 'first' | 'last';

/** Tecla de la lista (`KeyboardEvent.key`) → movimiento. Las flechas dan la vuelta. */
export const TAB_MOVES: ReadonlyMap<string, TabMove> = new Map([
  ['ArrowRight', 'next'],
  ['ArrowLeft', 'previous'],
  ['Home', 'first'],
  ['End', 'last'],
] as const);

/** Lo único que el recorrido necesita saber de una pestaña. */
export interface Disableable {
  disabled(): boolean;
}

/**
 * La primera pestaña habilitada a partir de una posición, en una dirección y dando la vuelta.
 *
 * @param tabs - Las pestañas, en orden.
 * @param from - Posición de partida (no se cuenta); puede ser `-1` o `tabs.length` para empezar por un extremo.
 * @param step - `1` hacia la derecha, `-1` hacia la izquierda.
 * @returns La pestaña, o `undefined` si no hay ninguna habilitada.
 * Complejidad: O(t) en tiempo y O(1) en memoria; t = pestañas.
 */
export function nextEnabled<T extends Disableable>(tabs: readonly T[], from: number, step: 1 | -1): T | undefined {
  for (let offset = 1; offset <= tabs.length; offset += 1) {
    const tab = tabs[(((from + step * offset) % tabs.length) + tabs.length) % tabs.length];
    if (tab !== undefined && !tab.disabled()) {
      return tab;
    }
  }
  return undefined;
}

/**
 * La pestaña a la que lleva un movimiento: la habilitada vecina, o la primera o la última habilitada.
 *
 * @param tabs - Las pestañas, en orden.
 * @param from - Posición de la pestaña con el foco.
 * @param move - El movimiento.
 * @returns La pestaña, o `undefined` si no hay ninguna habilitada.
 * Complejidad: O(t); t = pestañas.
 */
export function moveTarget<T extends Disableable>(tabs: readonly T[], from: number, move: TabMove): T | undefined {
  if (move === 'first' || move === 'last') {
    return move === 'first' ? nextEnabled(tabs, -1, 1) : nextEnabled(tabs, tabs.length, -1);
  }
  return nextEnabled(tabs, from, move === 'next' ? 1 : -1);
}
