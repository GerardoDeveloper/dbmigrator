// Ataque a parseIdentifier (001 T012) con entradas de tipo incorrecto: `RegExp.test` convierte su argumento a texto,
// así que un valor que no es string pero cuyo `toString()` da un UUID v7 pasa la validación y sale marcado como
// RunId siendo un objeto. El tipo `string` del parámetro no protege en tiempo de ejecución (un `JSON.parse` o un
// mensaje IPC mal mapeado lo traen como `unknown`), y el value object tiene que garantizar que su valor es un texto.
import { describe, expect, it } from 'vitest';

import { parseIdentifier } from '@domain/value-objects/Identifier';

const RFC_EXAMPLE = '017f22e2-79b0-7cc3-98c4-dc0c0c07398f';

/** Mete un valor de otro tipo por el parámetro `string`, como lo haría un borde sin validar. */
function smuggled(value: unknown): string {
  return value as string;
}

describe('parseIdentifier (adversarial)', () => {
  it.each([
    ['an object whose toString() is a UUID v7', { toString: () => RFC_EXAMPLE }],
    ['a one-element array holding a UUID v7', [RFC_EXAMPLE]],
    ['a String wrapper object', Object(RFC_EXAMPLE)],
  ])('rejects %s', (_label, value) => {
    expect(parseIdentifier('RunId', smuggled(value)).ok).toBe(false);
  });
});
