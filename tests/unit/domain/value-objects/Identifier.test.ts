// Identificadores tipados (001 T012, data-model.md §6.1): parseIdentifier acepta solo UUID v7 canónicos (RFC 9562,
// minúscula), rechaza con código y tipo sin repetir el texto, y las marcas no se mezclan en compilación.
import * as fc from 'fast-check';
import { describe, expect, expectTypeOf, it } from 'vitest';

import {
  parseIdentifier,
  type ChunkId,
  type IdentifierType,
  type InvalidIdentifierError,
  type ParsedIdentifier,
  type RunId,
} from '@domain/value-objects/Identifier';
import type { Result } from '@shared/result';

import { PROPERTY_PARAMS } from '../../../support/property.ts';

// UUID v7 de ejemplo del apéndice A.6 de RFC 9562.
const RFC_EXAMPLE = '017f22e2-79b0-7cc3-98c4-dc0c0c07398f';
const TYPES: readonly IdentifierType[] = [
  'RunId',
  'ChunkId',
  'ProfileId',
  'ConfirmationId',
  'AuthorizationId',
  'DraftId',
];
// Posiciones de los guiones en la forma canónica 8-4-4-4-12.
const HYPHENS: ReadonlySet<number> = new Set([8, 13, 18, 23]);

/** Reemplaza el carácter de la posición `index`. */
function replaceAt(text: string, index: number, char: string): string {
  return `${text.slice(0, index)}${char}${text.slice(index + 1)}`;
}

describe('parseIdentifier', () => {
  it('accepts the RFC 9562 example and keeps the text unchanged', () => {
    expect(parseIdentifier('RunId', RFC_EXAMPLE)).toStrictEqual({ ok: true, value: RFC_EXAMPLE });
  });

  it.each(TYPES)('rejects with code and type, without echoing the text (%s)', (type) => {
    expect(parseIdentifier(type, 'not-a-uuid')).toStrictEqual({
      ok: false,
      error: { code: 'INVALID_IDENTIFIER', identifierType: type },
    });
  });

  it.each([
    ['empty', ''],
    ['nil UUID', '00000000-0000-0000-0000-000000000000'],
    ['max UUID', 'ffffffff-ffff-ffff-ffff-ffffffffffff'],
    ['version 4', '017f22e2-79b0-4cc3-98c4-dc0c0c07398f'],
    ['version 8', '017f22e2-79b0-8cc3-98c4-dc0c0c07398f'],
    ['variant 0 (NCS)', '017f22e2-79b0-7cc3-78c4-dc0c0c07398f'],
    ['variant 110 (Microsoft)', '017f22e2-79b0-7cc3-c8c4-dc0c0c07398f'],
    ['upper case', '017F22E2-79B0-7CC3-98C4-DC0C0C07398F'],
    ['braces', '{017f22e2-79b0-7cc3-98c4-dc0c0c07398f}'],
    ['no hyphens', '017f22e279b07cc398c4dc0c0c07398f'],
    ['hyphen moved', '017f22e27-9b0-7cc3-98c4-dc0c0c07398f'],
    ['leading space', ' 017f22e2-79b0-7cc3-98c4-dc0c0c07398f'],
    ['trailing newline', '017f22e2-79b0-7cc3-98c4-dc0c0c07398f\n'],
    ['one digit short', '017f22e2-79b0-7cc3-98c4-dc0c0c07398'],
    ['one digit long', '017f22e2-79b0-7cc3-98c4-dc0c0c07398f0'],
    ['non-hex digit', '017f22e2-79b0-7cc3-98c4-dc0c0c07398g'],
    ['full-width digit', '017f22e2-79b0-7cc3-98c4-dc0c0c07398１'],
  ])('rejects %s', (_label, text) => {
    expect(parseIdentifier('ChunkId', text).ok).toBe(false);
  });

  it('accepts every variant digit of RFC 9562 (8, 9, a, b)', () => {
    for (const digit of '89ab') {
      expect(parseIdentifier('RunId', replaceAt(RFC_EXAMPLE, 19, digit)).ok).toBe(true);
    }
  });

  it('accepts any lower-case UUID v7', async () => {
    await fc.assert(
      fc.property(fc.uuid({ version: 7 }), fc.constantFrom(...TYPES), (text, type) => {
        expect(parseIdentifier(type, text)).toStrictEqual({ ok: true, value: text });
      }),
      PROPERTY_PARAMS,
    );
  });

  it('rejects every other UUID version', async () => {
    const otherVersions = [1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12, 13, 14, 15] as const;
    await fc.assert(
      fc.property(fc.uuid({ version: otherVersions }), (text) => {
        expect(parseIdentifier('ProfileId', text).ok).toBe(false);
      }),
      PROPERTY_PARAMS,
    );
  });

  it('rejects a UUID v7 with any single hex digit turned into a non-hex character', async () => {
    const hexPositions = Array.from(RFC_EXAMPLE, (_char, index) => index).filter((index) => !HYPHENS.has(index));
    await fc.assert(
      fc.property(
        fc.uuid({ version: 7 }),
        fc.constantFrom(...hexPositions),
        fc.constantFrom('g', 'G', 'z', '-', ' ', 'A', 'F'),
        (text, index, char) => {
          expect(parseIdentifier('RunId', replaceAt(text, index, char)).ok).toBe(false);
        },
      ),
      PROPERTY_PARAMS,
    );
  });

  it('rejects a huge text that starts with a valid UUID v7', () => {
    expect(parseIdentifier('RunId', RFC_EXAMPLE.repeat(100_000)).ok).toBe(false);
  });

  it('has the same shape as Result<T, InvalidIdentifierError> of shared', () => {
    expectTypeOf<ParsedIdentifier<'RunId'>>().toEqualTypeOf<Result<RunId, InvalidIdentifierError>>();
  });

  it('keeps brands apart at compile time', () => {
    const parsed = parseIdentifier('RunId', RFC_EXAMPLE);
    expectTypeOf(parsed).toEqualTypeOf<ParsedIdentifier<'RunId'>>();
    expectTypeOf<RunId>().not.toEqualTypeOf<ChunkId>();
    expectTypeOf<RunId>().not.toExtend<ChunkId>();
    expectTypeOf<string>().not.toExtend<RunId>();
    expectTypeOf<RunId>().toExtend<string>();
  });
});
