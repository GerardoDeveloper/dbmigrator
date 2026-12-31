// Saneamiento de nombres de archivo (001 T060, FR-003, §3.3): prueba de tabla. Cada fila es una entrada y el nombre
// que el contrato exige, igual en Linux y en Windows: la función no mira la plataforma.
import { describe, expect, it } from 'vitest';

import { FILE_NAME_REPLACEMENT, MAX_FILE_NAME_BYTES, sanitizeFileName } from '@lib/file-name';

const LIMIT = MAX_FILE_NAME_BYTES;

// [descripción, entrada, salida esperada]
type Row = readonly [string, string, string];

const KEPT: readonly Row[] = [
  ['a plain name', 'report.csv', 'report.csv'],
  ['a hidden-style name', '.gitignore', '.gitignore'],
  ['leading spaces', '  lead.txt', '  lead.txt'],
  ['non-ASCII letters', 'año-λ-日本.txt', 'año-λ-日本.txt'],
  ['an emoji', 'ok-😀.log', 'ok-😀.log'],
  ['fullwidth look-alikes, which Windows accepts', 'a＜b＞c', 'a＜b＞c'],
  ['a longer word that starts with a reserved name', 'CONSOLE.txt', 'CONSOLE.txt'],
  ['COM10, which is not reserved', 'COM10', 'COM10'],
  ['COM without a digit', 'COM', 'COM'],
  ['a superscript other than ¹²³', 'COM⁴', 'COM⁴'],
  ['a reserved name inside the stem', 'xCON.txt', 'xCON.txt'],
  ['a reserved name after the first dot', 'file.CON', 'file.CON'],
];

const REPLACED: readonly Row[] = [
  ['each forbidden ASCII character', 'a<b>c:d"e/f\\g|h?i*j', 'a_b_c_d_e_f_g_h_i_j'],
  ['C0 controls, DEL and C1 controls', 'a\u0000b\u001fc\u007fd\u0085e\u009ff', 'a_b_c_d_e_f'],
  ['a tab and a newline', 'tab\there\nx', 'tab_here_x'],
  ['a right-to-left override that disguises the extension', 'invoice\u202Etxt.exe', 'invoice_txt.exe'],
  [
    'the other bidi controls',
    'a\u061Cb\u200Ec\u200Fd\u202Ae\u202Bf\u202Cg\u202Dh\u2066i\u2067j\u2068k\u2069l',
    'a_b_c_d_e_f_g_h_i_j_k_l',
  ],
  ['a lone high surrogate', 'a\uD800b', 'a_b'],
  ['a lone low surrogate', '\uDC00x', '_x'],
  ['a path separator sequence', '../../etc/passwd', '.._.._etc_passwd'],
];

const RESERVED: readonly Row[] = [
  ['CON', 'CON', '_CON'],
  ['PRN in lower case', 'prn', '_prn'],
  ['AUX in mixed case', 'aUx', '_aUx'],
  ['NUL with an extension', 'NUL.txt', '_NUL.txt'],
  ['NUL with two extensions', 'Nul.tar.gz', '_Nul.tar.gz'],
  ['COM0', 'COM0', '_COM0'],
  ['COM1', 'com1', '_com1'],
  ['COM9 with an extension', 'COM9.log', '_COM9.log'],
  ['COM¹', 'COM¹', '_COM¹'],
  ['COM² with an extension', 'com².txt', '_com².txt'],
  ['COM³', 'COM³', '_COM³'],
  ['LPT0', 'LPT0', '_LPT0'],
  ['LPT1', 'lpt1', '_lpt1'],
  ['LPT9 with an extension', 'LPT9.csv', '_LPT9.csv'],
  ['LPT¹²³', 'LPT³', '_LPT³'],
  ['CONIN$', 'CONIN$', '_CONIN$'],
  ['CONOUT$ with an extension', 'conout$.x', '_conout$.x'],
  ['a space before the extension, which Windows ignores', 'CON .txt', '_CON .txt'],
  ['a trailing dot, which Windows strips', 'CON.', '_CON'],
  ['a reserved name revealed by stripping trailing spaces', 'AUX   ', '_AUX'],
];

const EDGES: readonly Row[] = [
  ['the empty name', '', FILE_NAME_REPLACEMENT],
  ['a single dot', '.', FILE_NAME_REPLACEMENT],
  ['two dots', '..', FILE_NAME_REPLACEMENT],
  ['only dots and spaces', ' . . ', FILE_NAME_REPLACEMENT],
  ['trailing dots and spaces', 'name. . ', 'name'],
  ['a trailing dot after the extension', 'file.txt.', 'file.txt'],
  ['decomposed accents, composed to NFC', 'cafe\u0301', 'caf\u00e9'],
  ['an already composed accent', 'caf\u00e9', 'caf\u00e9'],
  ['the ohm sign, which NFC maps to omega', '\u2126', '\u03a9'],
];

const LENGTHS: readonly Row[] = [
  ['ASCII over the limit', 'a'.repeat(LIMIT + 45), 'a'.repeat(LIMIT)],
  ['ASCII at the limit', 'b'.repeat(LIMIT), 'b'.repeat(LIMIT)],
  ['two-byte characters, without cutting one', 'é'.repeat(200), 'é'.repeat(127)],
  ['three-byte characters', '€'.repeat(100), '€'.repeat(85)],
  ['surrogate pairs, without splitting one', '😀'.repeat(100), '😀'.repeat(63)],
  ['a pair that would cross the limit', `a${'😀'.repeat(64)}`, `a${'😀'.repeat(63)}`],
  ['a cut that exposes a trailing space', `${'a'.repeat(LIMIT - 1)} ${'b'.repeat(10)}`, 'a'.repeat(LIMIT - 1)],
  ['a cut that exposes a reserved name', `CON${' '.repeat(300)}x`, '_CON'],
  ['a reserved name exactly at the limit', `CON.${'a'.repeat(LIMIT - 4)}`, `_CON.${'a'.repeat(LIMIT - 5)}`],
  ['decomposed accents measured after NFC', 'e\u0301'.repeat(200), '\u00e9'.repeat(127)],
  // Solo un prefijo de la entrada llega a NFC: lo que NFC más achica (4 unidades por carácter) todavía llena el límite.
  [
    'a long name of four-unit sequences that NFC composes',
    '\u03b1\u0313\u0300\u0345'.repeat(2000),
    '\u1f82'.repeat(85),
  ],
  ['a long decomposed Hangul name', '\u1100\u1161\u11a8'.repeat(3000), '\uac01'.repeat(85)],
  ['a long name of decomposed accents', 'e\u0301'.repeat(5000), '\u00e9'.repeat(127)],
];

describe('sanitizeFileName', () => {
  describe.each([
    ['keeps a valid name', KEPT],
    ['replaces each invalid code point with the replacement', REPLACED],
    ['prefixes Windows reserved names', RESERVED],
    ['handles empty, dot names, trailing dots and normalization', EDGES],
    ['limits the UTF-8 length', LENGTHS],
  ])('%s', (_group, rows) => {
    it.each(rows)('%s', (_name, input, expected) => {
      expect(sanitizeFileName(input)).toBe(expected);
    });
  });

  it('never exceeds the byte limit, whatever the input', () => {
    for (const [, input] of [...KEPT, ...REPLACED, ...RESERVED, ...EDGES, ...LENGTHS]) {
      expect(Buffer.byteLength(sanitizeFileName(input), 'utf8')).toBeLessThanOrEqual(LIMIT);
    }
  });

  it('may give two different inputs the same name: the contract does not promise uniqueness', () => {
    expect(sanitizeFileName('a<b')).toBe(sanitizeFileName('a>b'));
    expect(sanitizeFileName('cafe\u0301')).toBe(sanitizeFileName('caf\u00e9'));
  });

  it('uses an underscore as the replacement and 255 bytes as the limit', () => {
    expect(FILE_NAME_REPLACEMENT).toBe('_');
    expect(MAX_FILE_NAME_BYTES).toBe(255);
  });
});
