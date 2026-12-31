// Claves repetidas en los vectores dorados (001 FR-028): firstDuplicateKey encuentra una clave repetida dentro de un
// mismo objeto a cualquier profundidad, compara las claves decodificadas y no confunde valores, cadenas con comillas o
// llaves escapadas ni la misma clave en objetos distintos.
import { describe, expect, it } from 'vitest';

import { firstDuplicateKey } from '../../support/json-keys.ts';

describe('firstDuplicateKey', () => {
  it.each([
    ['a key repeated at the top level', '{"a":1,"b":2,"a":3}', 'a'],
    ['a key repeated in a nested object', '{"x":[{"k":1}, {"k":1,"k":2}]}', 'k'],
    ['the same key written with an escape', '{"a":1,"\\u0061":2}', 'a'],
    ['a key repeated after whitespace before the colon', '{"a" :1,\n "a"\t: 2}', 'a'],
    ['a key with an escaped quote', '{"a\\"b":1,"a\\"b":2}', 'a"b'],
  ])('finds %s', (_name, text, key) => {
    expect(firstDuplicateKey(text)).toBe(key);
  });

  it.each([
    ['distinct keys', '{"a":1,"b":{"a":2}}'],
    ['the same key in sibling objects', '[{"a":1},{"a":2}]'],
    ['a value equal to a key', '{"a":"a","b":["a","a"]}'],
    ['strings with braces, brackets and colons', '{"a":"}{][:","b":"\\\\","c":"x\\":"}'],
    ['a scalar document', '"a"'],
  ])('finds nothing in %s', (_name, text) => {
    expect(firstDuplicateKey(text)).toBeUndefined();
  });
});
