// Combinaciones de teclas de los atajos (010 FR-012): cómo se escriben, cómo se reconocen en un KeyboardEvent y cómo se
// muestran (texto visible y aria-keyshortcuts). Se reconocen por `KeyboardEvent.code`, que no depende de la distribución
// del teclado, y con la combinación exacta de modificadores (NC-010.5).

/** Ámbito de un atajo: `page` no actúa con un modal abierto ni durante `isComposing`; `global` sí (FR-012, H-06). */
export type ShortcutScope = 'page' | 'global';

/**
 * Combinación exacta: la tecla por su `KeyboardEvent.code` y cada modificador presente o ausente. `Meta` no figura
 * porque ningún atajo lo usa: un evento con `Meta` nunca coincide.
 */
export interface KeyCombo {
  readonly code: string;
  readonly ctrl: boolean;
  readonly alt: boolean;
  readonly shift: boolean;
}

/**
 * Un atajo del catálogo: su combinación, su ámbito, la clave i18n de su descripción (con sus parámetros ICU) y si una
 * tecla mantenida lo repite (`repeatable`; sin el dato, no: `Ctrl+Enter` mantenido no saltea pasos).
 */
export interface Shortcut {
  readonly id: string;
  readonly combo: KeyCombo;
  readonly scope: ShortcutScope;
  readonly descriptionKey: string;
  readonly descriptionParams?: Readonly<Record<string, number>>;
  readonly repeatable?: boolean;
}

/** Traduce una clave del catálogo i18n a su texto. */
export type Translate = (key: string) => string;

const LETTER = /^Key([A-Z])$/u;
const DIGIT = /^Digit(\d)$/u;
const FUNCTION_KEY = /^F\d{1,2}$/u;
// Teclas con nombre: su valor de `KeyboardEvent.key` para aria-keyshortcuts (WAI-ARIA 1.2). El texto visible sale de
// `keyboard.keys.<code>` en el catálogo i18n.
const NAMED_KEYS: ReadonlyMap<string, string> = new Map([
  ['Enter', 'Enter'],
  ['Tab', 'Tab'],
  ['ArrowLeft', 'ArrowLeft'],
  ['Comma', ','],
]);
const MODIFIER_TEXT_KEYS = {
  ctrl: 'keyboard.modifiers.ctrl',
  alt: 'keyboard.modifiers.alt',
  shift: 'keyboard.modifiers.shift',
};

/**
 * Clave de búsqueda de una combinación, la misma que arma `eventComboKey` para un evento.
 *
 * @param combo - La combinación.
 * @returns Un texto que identifica la combinación exacta (`KeyK:100`).
 * Complejidad: O(1).
 */
export function comboKey(combo: KeyCombo): string {
  return `${combo.code}:${flag(combo.ctrl)}${flag(combo.alt)}${flag(combo.shift)}`;
}

/**
 * Clave de búsqueda de un evento de teclado, o `null` si no puede ser un atajo.
 *
 * Porqué `null` con `Meta` o `AltGraph`: ningún atajo los usa, y `AltGr` en Linux llega como `AltGraph` sin `Ctrl`;
 * en Windows llega como `Ctrl+Alt`, que ya no coincide con `Ctrl+dígito` porque la combinación es exacta.
 *
 * @param event - El `keydown`.
 * @returns La clave, comparable con `comboKey`, o `null`.
 * Complejidad: O(1).
 */
export function eventComboKey(event: KeyboardEvent): string | null {
  if (event.metaKey || event.getModifierState('AltGraph')) {
    return null;
  }
  return comboKey({ code: event.code, ctrl: event.ctrlKey, alt: event.altKey, shift: event.shiftKey });
}

/**
 * Índice del catálogo por combinación, para encontrar el atajo de un evento en O(1).
 *
 * Porqué la combinación es única en todo el catálogo y no solo por ámbito: un evento tiene que llevar a un solo atajo,
 * y la parada de emergencia (global) se valida contra el catálogo entero (FR-012, H-25).
 *
 * @param catalog - Los atajos.
 * @returns Combinación (`comboKey`) → atajo.
 * @throws {RangeError} Si dos atajos comparten combinación.
 * Complejidad: O(n) en tiempo y memoria; n = atajos del catálogo.
 */
export function indexShortcuts(catalog: readonly Shortcut[]): ReadonlyMap<string, Shortcut> {
  const index = new Map<string, Shortcut>();
  for (const shortcut of catalog) {
    const key = comboKey(shortcut.combo);
    const previous = index.get(key);
    if (previous !== undefined) {
      throw new RangeError(`Los atajos ${previous.id} y ${shortcut.id} comparten la combinación ${key}`);
    }
    index.set(key, shortcut);
  }
  return index;
}

/**
 * Valor de `aria-keyshortcuts` de una combinación (`Control+Shift+Tab`), con los nombres de WAI-ARIA.
 *
 * @param combo - La combinación.
 * @returns El valor del atributo.
 * @throws {RangeError} Si la tecla no tiene nombre conocido.
 * Complejidad: O(1).
 */
export function ariaKeyShortcuts(combo: KeyCombo): string {
  const parts = [combo.ctrl ? 'Control' : '', combo.alt ? 'Alt' : '', combo.shift ? 'Shift' : ''];
  return [...parts.filter((part) => part !== ''), ariaKey(combo.code)].join('+');
}

/**
 * Texto visible de una combinación (`Ctrl+Mayús+Tab`), para el tooltip y la lista de atajos.
 *
 * @param combo - La combinación.
 * @param translate - Traduce las claves i18n de los modificadores y de las teclas con nombre.
 * @returns El texto. Las letras, los dígitos y las teclas de función no se traducen.
 * @throws {RangeError} Si la tecla no tiene nombre conocido.
 * Complejidad: O(1).
 */
export function shortcutText(combo: KeyCombo, translate: Translate): string {
  const modifiers = (['ctrl', 'alt', 'shift'] as const).filter((modifier) => combo[modifier]);
  const key = literalKey(combo.code) ?? (NAMED_KEYS.has(combo.code) ? translate(`keyboard.keys.${combo.code}`) : null);
  if (key === null) {
    throw new RangeError(`La tecla ${combo.code} no tiene nombre`);
  }
  return [...modifiers.map((modifier) => translate(MODIFIER_TEXT_KEYS[modifier])), key].join('+');
}

/**
 * Nombre WAI-ARIA de una tecla.
 *
 * @param code - `KeyboardEvent.code`.
 * @returns El nombre.
 * @throws {RangeError} Si la tecla no tiene nombre conocido.
 */
function ariaKey(code: string): string {
  const name = literalKey(code) ?? NAMED_KEYS.get(code);
  if (name === undefined) {
    throw new RangeError(`La tecla ${code} no tiene nombre`);
  }
  return name;
}

/**
 * Nombre de una tecla que se escribe igual en todo idioma: letra, dígito o tecla de función.
 *
 * @param code - `KeyboardEvent.code`.
 * @returns La letra, el dígito o el nombre de la tecla de función; `undefined` para las demás.
 */
function literalKey(code: string): string | undefined {
  return LETTER.exec(code)?.[1] ?? DIGIT.exec(code)?.[1] ?? (FUNCTION_KEY.test(code) ? code : undefined);
}

/**
 * Un modificador como dígito de la clave de búsqueda.
 *
 * @param pressed - Si el modificador está presente.
 * @returns `1` o `0`.
 */
function flag(pressed: boolean): string {
  return pressed ? '1' : '0';
}
