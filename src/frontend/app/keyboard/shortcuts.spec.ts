// 010 T017 (a), FR-012 y SC-004: pruebas de unidad del catálogo de atajos, escritas antes del catálogo (T018). Fallan si
// dos atajos comparten combinación en el mismo ámbito, si alguno no tiene descripción en es-AR.json, si alguno pisa la
// edición de texto o no lleva modificador, o si AltGr (Ctrl+Alt en Windows, AltGraph en Linux) dispara Ctrl+dígito.
import catalog from '@shared/i18n/es-AR.json';
import { describe, expect, it } from 'vitest';

import {
  ariaKeyShortcuts,
  comboKey,
  eventComboKey,
  indexShortcuts,
  shortcutText,
  type KeyCombo,
  type Shortcut,
} from './key-combo';
import { SHORTCUTS, TAB_NUMBERS, shortcutById, tabShortcutId } from './shortcuts';

/**
 * Busca un texto del catálogo es-AR por su ruta con puntos; falla la prueba si no existe o está vacío.
 *
 * @param key - Ruta de la clave (`keyboard.shortcuts.next`).
 * @returns El texto.
 * @throws {Error} Si la clave no existe, no es un texto o está vacía.
 */
function translate(key: string): string {
  let node: unknown = catalog;
  for (const part of key.split('.')) {
    node = typeof node === 'object' && node !== null ? (node as Record<string, unknown>)[part] : undefined;
  }
  if (typeof node !== 'string' || node.trim() === '') {
    throw new Error(`es-AR.json no tiene el texto ${key}`);
  }
  return node;
}

/**
 * Arma un evento de teclado como lo manda el navegador.
 *
 * @param code - `KeyboardEvent.code`.
 * @param init - Modificadores y demás campos.
 * @returns El evento, sin despachar.
 */
function keydown(code: string, init: KeyboardEventInit = {}): KeyboardEvent {
  return new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true, ...init });
}

const combo = (code: string, mods: Partial<KeyCombo> = {}): KeyCombo => ({
  code,
  ctrl: false,
  alt: false,
  shift: false,
  ...mods,
});

// Atajos de edición de texto que ningún atajo puede pisar (FR-012).
const TEXT_EDITING = ['KeyC', 'KeyV', 'KeyX', 'KeyZ', 'KeyY', 'KeyA'].map((code) => combo(code, { ctrl: true }));

describe('catálogo de atajos (FR-012)', () => {
  it('trae las combinaciones de FR-012 y §27.8, sin la parada de emergencia (la registra 009 T011)', () => {
    const keys = new Set(SHORTCUTS.map((shortcut) => comboKey(shortcut.combo)));
    const expected = [
      combo('Enter', { ctrl: true }),
      combo('ArrowLeft', { alt: true }),
      combo('KeyK', { ctrl: true }),
      combo('Comma', { ctrl: true }),
      combo('F1'),
      combo('F1', { shift: true }),
      combo('Tab', { ctrl: true }),
      combo('Tab', { ctrl: true, shift: true }),
      ...TAB_NUMBERS.map((n) => combo(`Digit${String(n)}`, { ctrl: true })),
    ].map(comboKey);

    expect([...keys].sort()).toEqual([...expected].sort());
    expect(SHORTCUTS).toHaveLength(expected.length);
  });

  it('no hay dos atajos con la misma combinación en el mismo ámbito', () => {
    const seen = new Map<string, string>();
    const repeated: string[] = [];
    for (const shortcut of SHORTCUTS) {
      const key = `${shortcut.scope}:${comboKey(shortcut.combo)}`;
      const previous = seen.get(key);
      if (previous !== undefined) {
        repeated.push(`${previous} y ${shortcut.id}`);
      }
      seen.set(key, shortcut.id);
    }

    expect(repeated).toEqual([]);
  });

  it('cada atajo tiene un id único y su descripción en es-AR.json', () => {
    const ids = SHORTCUTS.map((shortcut) => shortcut.id);

    expect(new Set(ids).size).toBe(ids.length);
    for (const shortcut of SHORTCUTS) {
      expect(() => translate(shortcut.descriptionKey), shortcut.id).not.toThrow();
    }
  });

  it('cada atajo de pestaña N lleva su número como parámetro de la descripción', () => {
    for (const n of TAB_NUMBERS) {
      expect(shortcutById(tabShortcutId(n)).descriptionParams).toEqual({ n });
    }
  });

  it('todos llevan Ctrl o Alt, salvo las teclas de función (WCAG 2.2 2.1.4)', () => {
    const bare = SHORTCUTS.filter(({ combo: c }) => !c.ctrl && !c.alt && !/^F\d{1,2}$/u.test(c.code));

    expect(bare.map((shortcut) => shortcut.id)).toEqual([]);
  });

  it('ninguno pisa Ctrl+C/V/X/Z/Y/A', () => {
    const editing = new Set(TEXT_EDITING.map(comboKey));

    expect(SHORTCUTS.filter((shortcut) => editing.has(comboKey(shortcut.combo))).map((s) => s.id)).toEqual([]);
  });

  it('todos son del ámbito de la página: el global solo lo usa la parada de emergencia', () => {
    expect(SHORTCUTS.filter((shortcut) => shortcut.scope !== 'page')).toEqual([]);
  });

  it('el texto visible de cada atajo sale del catálogo es-AR, sin claves faltantes', () => {
    for (const shortcut of SHORTCUTS) {
      expect(() => shortcutText(shortcut.combo, translate), shortcut.id).not.toThrow();
    }
  });
});

describe('reconocimiento de la combinación (FR-012, NC-010.5)', () => {
  const index = indexShortcuts(SHORTCUTS);
  const find = (event: KeyboardEvent): Shortcut | undefined => {
    const key = eventComboKey(event);
    return key === null ? undefined : index.get(key);
  };

  it('Ctrl+dígito exacto encuentra la pestaña N', () => {
    for (const n of TAB_NUMBERS) {
      expect(find(keydown(`Digit${String(n)}`, { ctrlKey: true }))?.id).toBe(tabShortcutId(n));
    }
  });

  it('AltGr en Windows (Ctrl+Alt) no dispara Ctrl+dígito', () => {
    for (const n of TAB_NUMBERS) {
      expect(find(keydown(`Digit${String(n)}`, { ctrlKey: true, altKey: true }))).toBeUndefined();
    }
  });

  it('AltGr en Linux (AltGraph) no dispara nada, aunque venga con Ctrl', () => {
    const altGraph = { modifierAltGraph: true, key: '@' };

    expect(find(keydown('Digit2', altGraph))).toBeUndefined();
    expect(find(keydown('Digit2', { ...altGraph, ctrlKey: true }))).toBeUndefined();
  });

  it('exige la combinación exacta: un modificador de más no encuentra nada', () => {
    expect(find(keydown('Digit1', { ctrlKey: true, shiftKey: true }))).toBeUndefined();
    expect(find(keydown('Digit1', { ctrlKey: true, metaKey: true }))).toBeUndefined();
    expect(find(keydown('KeyK', { ctrlKey: true, altKey: true }))).toBeUndefined();
    expect(find(keydown('Digit1'))).toBeUndefined();
    expect(find(keydown('F1', { ctrlKey: true }))).toBeUndefined();
  });

  it('se reconoce por code, no por key: la distribución del teclado no importa', () => {
    // En una distribución francesa la tecla Digit1 escribe «&»; el atajo es el mismo.
    expect(find(keydown('Digit1', { ctrlKey: true, key: '&' }))?.id).toBe('goToTab1');
    expect(find(keydown('Slash', { ctrlKey: true, key: '-' }))).toBeUndefined();
  });

  it('Shift+F1 y F1 son atajos distintos; Ctrl+Tab y Ctrl+Shift+Tab también', () => {
    expect(find(keydown('F1'))?.id).toBe('help');
    expect(find(keydown('F1', { shiftKey: true }))?.id).toBe('shortcutList');
    expect(find(keydown('Tab', { ctrlKey: true }))?.id).toBe('nextTab');
    expect(find(keydown('Tab', { ctrlKey: true, shiftKey: true }))?.id).toBe('previousTab');
  });

  it('indexShortcuts rechaza un catálogo con dos atajos en la misma combinación', () => {
    const twice: Shortcut[] = [
      { id: 'a', combo: combo('KeyK', { ctrl: true }), scope: 'page', descriptionKey: 'x' },
      { id: 'b', combo: combo('KeyK', { ctrl: true }), scope: 'global', descriptionKey: 'y' },
    ];

    expect(() => indexShortcuts(twice)).toThrow(RangeError);
  });
});

describe('texto y aria-keyshortcuts del atajo (FR-012)', () => {
  it.each<[string, KeyCombo, string]>([
    ['Ctrl+Enter', combo('Enter', { ctrl: true }), 'Control+Enter'],
    ['Alt+←', combo('ArrowLeft', { alt: true }), 'Alt+ArrowLeft'],
    ['Ctrl+K', combo('KeyK', { ctrl: true }), 'Control+K'],
    ['Ctrl+,', combo('Comma', { ctrl: true }), 'Control+,'],
    ['F1', combo('F1'), 'F1'],
    ['Mayús+F1', combo('F1', { shift: true }), 'Shift+F1'],
    ['Ctrl+3', combo('Digit3', { ctrl: true }), 'Control+3'],
    ['Ctrl+Mayús+Tab', combo('Tab', { ctrl: true, shift: true }), 'Control+Shift+Tab'],
  ])('%s', (text, keyCombo, aria) => {
    expect(shortcutText(keyCombo, translate)).toBe(text);
    expect(ariaKeyShortcuts(keyCombo)).toBe(aria);
  });

  it('una tecla sin nombre conocido lanza en vez de inventar un texto', () => {
    expect(() => ariaKeyShortcuts(combo('IntlBackslash', { ctrl: true }))).toThrow(RangeError);
  });
});
