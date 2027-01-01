// Propiedades del saneamiento de nombres (001 T060, §16.2 técnica 10): para cualquier texto, la salida es un nombre
// válido en Linux y en Windows, y sanear dos veces da lo mismo que sanear una. La validez se comprueba con un oráculo
// escrito acá, independiente del módulo.
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { MAX_FILE_NAME_BYTES, sanitizeFileName } from '@lib/file-name';

import { PROPERTY_PARAMS } from '../../../support/property.ts';

const FORBIDDEN = new Set(['<', '>', ':', '"', '/', '\\', '|', '?', '*']);
const BIDI = new Set([0x061c, 0x200e, 0x200f, 0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067, 0x2068, 0x2069]);
const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '¹', '²', '³'];
const RESERVED = new Set([
  'CON',
  'PRN',
  'AUX',
  'NUL',
  'CONIN$',
  'CONOUT$',
  ...DIGITS.flatMap((digit) => [`COM${digit}`, `LPT${digit}`]),
]);

// Indica si un punto de código no puede ir en un nombre.
function isInvalidChar(char: string): boolean {
  const code = char.codePointAt(0) ?? 0;
  const loneSurrogate = char.length === 1 && code >= 0xd800 && code <= 0xdfff;
  const control = code <= 0x1f || (code >= 0x7f && code <= 0x9f);
  return FORBIDDEN.has(char) || BIDI.has(code) || loneSurrogate || control;
}

// Indica si Windows trata el nombre como un dispositivo.
function isReserved(name: string): boolean {
  const stem = (name.split('.')[0] ?? '').replace(/ +$/u, '');
  return RESERVED.has(stem.toUpperCase());
}

// Por qué no es válido `name`, o `undefined` si lo es.
function invalidity(name: string): string | undefined {
  if (name === '' || name === '.' || name === '..') return 'empty or dot name';
  if (Buffer.byteLength(name, 'utf8') > MAX_FILE_NAME_BYTES) return 'too long';
  if (name.endsWith('.') || name.endsWith(' ')) return 'trailing dot or space';
  if (name.normalize('NFC') !== name) return 'not NFC';
  // Array.from recorre por puntos de código: un par sustituto válido es un elemento y uno suelto, otro.
  if (Array.from(name).some(isInvalidChar)) return 'invalid code point';
  return isReserved(name) ? 'reserved' : undefined;
}

// Unidades UTF-16 sueltas, incluidas las mitades de pares sustitutos.
const anyUnit = fc.integer({ min: 0, max: 0xffff }).map((code) => String.fromCharCode(code));
// Piezas que ejercitan cada regla: reservados, puntos, espacios, prohibidos, bidi, acentos combinables y emojis.
const tricky = fc.constantFrom(
  ...[...RESERVED].flatMap((name) => [name, name.toLowerCase()]),
  '.',
  ' ',
  '<',
  ':',
  '\\',
  '\u0000',
  '\u202e',
  '\u0301',
  'e',
  'é',
  '€',
  '😀',
  '\ud83d',
  'a',
);
const names = fc.oneof(
  fc.string({ unit: anyUnit, maxLength: 300 }),
  fc.string({ unit: 'binary', maxLength: 300 }),
  fc.string({ unit: tricky, maxLength: 120 }),
);

describe('sanitizeFileName properties', () => {
  it('always returns a valid name', async () => {
    await fc.assert(
      fc.property(names, (input) => {
        expect(invalidity(sanitizeFileName(input))).toBeUndefined();
      }),
      PROPERTY_PARAMS,
    );
  });

  it('is idempotent', async () => {
    await fc.assert(
      fc.property(names, (input) => {
        const once = sanitizeFileName(input);

        expect(sanitizeFileName(once)).toBe(once);
      }),
      PROPERTY_PARAMS,
    );
  });

  it('returns a valid name unchanged', async () => {
    await fc.assert(
      fc.property(names, (input) => {
        fc.pre(invalidity(input) === undefined);

        expect(sanitizeFileName(input)).toBe(input);
      }),
      PROPERTY_PARAMS,
    );
  });
});
