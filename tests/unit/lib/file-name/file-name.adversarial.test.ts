// Pruebas adversariales del saneamiento de nombres (001 T060, FR-003; 015 FR-011 y FR-045): Unicode que NFC hace
// crecer o reordena, cortes justo en el límite, reservados que aparecen después de cortar y el costo de una entrada
// hostil. El costo se cuenta con un modelo del trabajo de NFC, sin reloj.
import * as fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';

import { FILE_NAME_REPLACEMENT, MAX_FILE_NAME_BYTES, sanitizeFileName } from '@lib/file-name';

import { PROPERTY_PARAMS } from '../../../support/property.ts';
import { assertScale, MIN_SCALE_SIZE, type OperationCounter } from '../../../support/scale.ts';

const LIMIT = MAX_FILE_NAME_BYTES;
const NON_STARTER = /\p{M}/u;

// Costo de NFC sobre un texto según UAX #15: el reordenamiento canónico de una tira de marcas combinables es una
// inserción ordenada, cuadrática en el largo de la tira (por eso existe el Stream-Safe Text Format, que la corta en
// 30). Cuenta una operación por unidad más el cuadrado de cada tira de marcas.
function nfcCost(text: string): number {
  let cost = text.length;
  let run = 0;
  for (const char of text) {
    if (NON_STARTER.test(char)) {
      run += 1;
    } else {
      cost += run * run;
      run = 0;
    }
  }
  return cost + run * run;
}

// Base y una tira de marcas que alternan clase combinable 230 (U+0301) y 220 (U+0316): NFC las tiene que reordenar.
function hostileMarks(n: number): string {
  return `a${'\u0301\u0316'.repeat(Math.ceil(n / 2))}`.slice(0, n);
}

function sanitizeHostile(n: number, counter: OperationCounter): undefined {
  const input = hostileMarks(n);
  const normalize = vi.spyOn(String.prototype, 'normalize');
  const output = sanitizeFileName(input);
  for (const context of normalize.mock.contexts) counter.tick(nfcCost(String(context)));
  normalize.mockRestore();
  if (Buffer.byteLength(output, 'utf8') > LIMIT) throw new Error('el nombre saneado pasó el límite');
  return undefined;
}

describe('sanitizeFileName against hostile input sizes', () => {
  // Defecto: normaliza la entrada entera antes de cortar, así una tira larga de marcas cuesta O(n²) y bloquea el
  // hilo (medido fuera de la prueba: 160.000 unidades, unos 5 s), aunque la salida nunca pasa de 255 bytes.
  it('does work linear in the length even with a long run of combining marks', () => {
    const measurement = assertScale({ size: MIN_SCALE_SIZE, growth: 'linear', run: sanitizeHostile });

    expect(measurement.ratio).toBeLessThanOrEqual(measurement.limit);
  });
});

// [descripción, entrada, salida esperada]
type Row = readonly [string, string, string];

const NFC_GROWTH: readonly Row[] = [
  // U+0958 es una exclusión de composición: NFC la escribe como U+0915 U+093C y pasa de 3 a 6 bytes.
  [
    'a composition exclusion that NFC doubles, cut by code point',
    '\u0958'.repeat(50),
    `${'\u0915\u093c'.repeat(42)}\u0915`,
  ],
  ['a decomposed Hangul syllable, composed before measuring', '\u1100\u1161\u11a8'.repeat(100), '\uac01'.repeat(85)],
  ['a reserved name followed by a combining mark, which is not reserved', 'CON\u0301', 'CO\u0143'],
  ['a reserved name revealed by a cut that drops a trailing dot run', `NUL${'.'.repeat(400)}x`, '_NUL'],
  ['the line and paragraph separators, valid on both systems', 'a\u2028b\u2029c', 'a\u2028b\u2029c'],
];

describe('sanitizeFileName with Unicode that NFC changes', () => {
  it.each(NFC_GROWTH)('%s', (_name, input, expected) => {
    expect(sanitizeFileName(input)).toBe(expected);
  });
});

// Piezas que cambian con NFC o que caen justo en el corte: exclusiones de composición, jamos de Hangul, signos que NFC
// reemplaza por otros, marcas con clases combinables distintas, ZWJ, banderas, reservados, puntos y espacios.
const piece = fc.constantFrom(
  '\u0958',
  '\ufb2c',
  '\u0344',
  '\u{1d15e}',
  '\u1100',
  '\u1161',
  '\u11a8',
  '\u2126',
  '\u212b',
  '\u0301',
  '\u0316',
  '\u0328',
  '\u200d',
  '\u{1f1e6}',
  '\u{1f1f7}',
  '\u{1f468}',
  'CON',
  'nul',
  'COM¹',
  '.',
  ' ',
  ':',
  'e',
);
// Un relleno ASCII que deja el resto justo alrededor del límite de bytes.
const nearLimit = fc
  .tuple(fc.integer({ min: LIMIT - 12, max: LIMIT + 2 }), fc.array(piece, { maxLength: 12 }))
  .map(([pad, tail]) => 'a'.repeat(pad) + tail.join(''));
const reservedTail = fc
  .tuple(fc.constantFrom('CON', 'aux', 'LPT³'), fc.array(piece, { maxLength: 40 }))
  .map(([stem, tail]) => stem + tail.join(''));
const hostileNames = fc.oneof(nearLimit, reservedTail, fc.string({ unit: piece, maxLength: 150 }));

describe('sanitizeFileName properties near the byte limit and with NFC changes', () => {
  it('returns NFC within the limit, without a trailing dot or space and never empty', async () => {
    await fc.assert(
      fc.property(hostileNames, (input) => {
        const output = sanitizeFileName(input);

        expect(output.normalize('NFC')).toBe(output);
        expect(Buffer.byteLength(output, 'utf8')).toBeLessThanOrEqual(LIMIT);
        expect(/[. ]$/u.test(output)).toBe(false);
        expect(output.length).toBeGreaterThan(0);
      }),
      PROPERTY_PARAMS,
    );
  });

  it('is idempotent', async () => {
    await fc.assert(
      fc.property(hostileNames, (input) => {
        const once = sanitizeFileName(input);

        expect(sanitizeFileName(once)).toBe(once);
      }),
      PROPERTY_PARAMS,
    );
  });

  it('never leaves a Windows device name, whatever the tail', async () => {
    await fc.assert(
      fc.property(reservedTail, (input) => {
        const stem = (sanitizeFileName(input).split('.')[0] ?? '').replace(/ +$/u, '').toUpperCase();

        expect(['CON', 'AUX', 'LPT³']).not.toContain(stem);
      }),
      PROPERTY_PARAMS,
    );
  });

  it('keeps the replacement only where something was replaced or prefixed', () => {
    expect(sanitizeFileName(FILE_NAME_REPLACEMENT.repeat(LIMIT + 1))).toBe(FILE_NAME_REPLACEMENT.repeat(LIMIT));
  });
});
