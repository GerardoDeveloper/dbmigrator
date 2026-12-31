// Ruta de campo del IPC (001 T031): solo claves declaradas por el esquema e índices de arreglos; la clave de un registro
// o una desconocida cortan la ruta, porque son datos del usuario.
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { declaredPath, pathSegments } from '@main/ipc/declaredPath';

import { PROPERTY_PARAMS } from '../../../support/property';

const Schema = z.strictObject({
  tls: z.strictObject({ mode: z.string() }).optional(),
  tags: z.array(z.strictObject({ label: z.string() })).default([]),
  extras: z.record(z.string(), z.number()).nullable(),
});

describe('declaredPath', () => {
  it.each<[string, readonly PropertyKey[], string | undefined]>([
    ['an empty path', [], undefined],
    ['a nested key under optional', ['tls', 'mode'], 'tls.mode'],
    ['an index under default', ['tags', 0, 'label'], 'tags.0.label'],
    ['a record key under nullable', ['extras', 'secret'], 'extras'],
    ['an unknown top-level key', ['secret'], undefined],
    ['a string index on an array', ['tags', '0'], 'tags'],
    ['a numeric key on an object', [0], undefined],
    ['a symbol', [Symbol('tls')], undefined],
    ['a prototype key', ['constructor'], undefined],
  ])('keeps only the declared prefix of %s', (_case, path, expected) => {
    expect(declaredPath(Schema, path)).toBe(expected);
  });

  it('reaches a declared numeric object key from a handler field path', () => {
    const Numbered = z.strictObject({ '0': z.strictObject({ name: z.string() }) });
    expect(declaredPath(Numbered, pathSegments('0.name'))).toBe('0.name');
    expect(declaredPath(Numbered, ['0', 'name'])).toBe('0.name');
    expect(declaredPath(Numbered, pathSegments('1.name'))).toBeUndefined();
  });

  it('never returns a segment the schema does not declare (property)', async () => {
    const declared = new Set(['tls', 'mode', 'tags', 'label', 'extras']);
    await fc.assert(
      fc.property(fc.array(fc.oneof(fc.string(), fc.nat())), (path) => {
        const kept = declaredPath(Schema, path);
        return (
          kept === undefined || kept.split('.').every((segment) => declared.has(segment) || /^\d+$/u.test(segment))
        );
      }),
      PROPERTY_PARAMS,
    );
  });
});

describe('pathSegments', () => {
  it('reads canonical indexes as numbers and the rest as keys', () => {
    expect(pathSegments('tags.0.label.01.-1.10')).toStrictEqual(['tags', 0, 'label', '01', '-1', 10]);
  });

  it('splits an empty path into one empty key', () => {
    expect(pathSegments('')).toStrictEqual(['']);
  });
});
