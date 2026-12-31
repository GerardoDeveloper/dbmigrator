// Catálogo único de atajos de teclado (010 FR-012): de acá salen el manejo del teclado (KeyboardShortcuts) y, en la
// Etapa 6, la pantalla «Ayuda → Atajos» (T018). Las descripciones son claves de `keyboard.shortcuts` en es-AR.json.
// Un atajo puede figurar sin manejador todavía: sin registro no captura la tecla. La parada de emergencia no está acá:
// la agrega 009 T011, con ámbito `global`.
import type { KeyCombo, Shortcut } from './key-combo';

/** Números de pestaña con atajo `Ctrl+N` y número visible (FR-013); la 10 en adelante no lleva ni uno ni otro. */
export const TAB_NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;

/** Número de una pestaña con atajo. */
export type TabNumber = (typeof TAB_NUMBERS)[number];

/** Identificador de un atajo del catálogo. */
export type ShortcutId =
  'next' | 'back' | 'search' | 'settings' | 'help' | 'shortcutList' | 'nextTab' | 'previousTab' | `goToTab${TabNumber}`;

/** Un atajo del catálogo de la app, con su identificador tipado. */
export interface CatalogShortcut extends Shortcut {
  readonly id: ShortcutId;
}

const DESCRIPTIONS = 'keyboard.shortcuts';
// Identificador del atajo de cada pestaña, escrito entero para que el tipo sea exacto sin conversiones.
const TAB_IDS: Readonly<Record<TabNumber, `goToTab${TabNumber}`>> = {
  1: 'goToTab1',
  2: 'goToTab2',
  3: 'goToTab3',
  4: 'goToTab4',
  5: 'goToTab5',
  6: 'goToTab6',
  7: 'goToTab7',
  8: 'goToTab8',
  9: 'goToTab9',
};

/**
 * Arma una combinación con los modificadores pedidos y los demás ausentes.
 *
 * @param code - `KeyboardEvent.code`.
 * @param modifiers - Modificadores presentes.
 * @returns La combinación exacta.
 */
function keys(code: string, modifiers: Partial<Omit<KeyCombo, 'code'>> = {}): KeyCombo {
  return { code, ctrl: false, alt: false, shift: false, ...modifiers };
}

/**
 * Arma un atajo del ámbito de la página.
 *
 * @param id - Identificador; también es la clave de su descripción bajo `keyboard.shortcuts`.
 * @param combo - La combinación.
 * @returns El atajo.
 */
function pageShortcut(id: Exclude<ShortcutId, `goToTab${TabNumber}`>, combo: KeyCombo): CatalogShortcut {
  return { id, combo, scope: 'page', descriptionKey: `${DESCRIPTIONS}.${id}` };
}

/**
 * Identificador del atajo que va a la pestaña N.
 *
 * @param n - Número de pestaña, de 1 a 9.
 * @returns `goToTab<n>`.
 */
export function tabShortcutId(n: TabNumber): `goToTab${TabNumber}` {
  return TAB_IDS[n];
}

/** El catálogo: §27.8 más las pestañas de FR-013 y `Shift+F1` (no `Ctrl+/`, que en es/latam es `Ctrl+-`, el zoom). */
export const SHORTCUTS: readonly CatalogShortcut[] = [
  pageShortcut('next', keys('Enter', { ctrl: true })),
  pageShortcut('back', keys('ArrowLeft', { alt: true })),
  pageShortcut('search', keys('KeyK', { ctrl: true })),
  pageShortcut('settings', keys('Comma', { ctrl: true })),
  pageShortcut('help', keys('F1')),
  pageShortcut('shortcutList', keys('F1', { shift: true })),
  // Recorrer pestañas con la tecla mantenida es útil y no tiene efectos: estas dos repiten.
  { ...pageShortcut('nextTab', keys('Tab', { ctrl: true })), repeatable: true },
  { ...pageShortcut('previousTab', keys('Tab', { ctrl: true, shift: true })), repeatable: true },
  ...TAB_NUMBERS.map((n): CatalogShortcut => ({
    id: tabShortcutId(n),
    combo: keys(`Digit${String(n)}`, { ctrl: true }),
    scope: 'page',
    descriptionKey: `${DESCRIPTIONS}.goToTab`,
    descriptionParams: { n },
  })),
];

const BY_ID: ReadonlyMap<ShortcutId, CatalogShortcut> = new Map(SHORTCUTS.map((shortcut) => [shortcut.id, shortcut]));

/**
 * Un atajo del catálogo por su identificador, para dar su `aria-keyshortcuts` y su texto a un control.
 *
 * @param id - Identificador.
 * @returns El atajo.
 * @throws {RangeError} Si el catálogo no lo tiene (no pasa con un `ShortcutId` válido).
 * Complejidad: O(1).
 */
export function shortcutById(id: ShortcutId): CatalogShortcut {
  const shortcut = BY_ID.get(id);
  if (shortcut === undefined) {
    throw new RangeError(`El atajo ${id} no está en el catálogo`);
  }
  return shortcut;
}
