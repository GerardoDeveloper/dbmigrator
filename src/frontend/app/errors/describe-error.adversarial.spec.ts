// Pruebas adversariales de describeError (001 T014): la línea de consola nunca lleva datos del error, y armarla nunca
// lanza, aunque el valor lanzado sea hostil (getters que lanzan, Proxy, `name` o `code` manipulados).
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { describeError } from './describe-error';

// Forma fija de la línea: solo tipo, código y conteo.
const LINE = /^dbm: unhandled error kind=[A-Za-z][A-Za-z0-9]{0,39} code=(-|-?\d+) count=\d+$/;
const SECRET = 'hunter2';

/**
 * Objeto cuyo campo lanza al leerlo, con el secreto en el mensaje.
 *
 * @param field - Campo hostil.
 * @returns El objeto.
 */
function throwingGetter(field: string): object {
  return Object.defineProperty(new Error(SECRET), field, {
    get(): never {
      throw new Error(SECRET);
    },
  });
}

describe('describeError (adversarial)', () => {
  it('no lanza con un name que lanza al leerlo', () => {
    expect(() => describeError(throwingGetter('name'), 1)).not.toThrow();
  });

  it('no lanza con un code que lanza al leerlo', () => {
    expect(() => describeError(throwingGetter('code'), 1)).not.toThrow();
  });

  it('no lanza con un Proxy cuyo get lanza', () => {
    const hostile = new Proxy(
      {},
      {
        get(): never {
          throw new Error(SECRET);
        },
      },
    );

    expect(() => describeError(hostile, 1)).not.toThrow();
  });

  it('no lanza con un Proxy revocado', () => {
    const { proxy, revoke } = Proxy.revocable({}, {});
    revoke();

    expect(() => describeError(proxy, 1)).not.toThrow();
  });

  it('un name con forma de identificador pero que es un secreto no llega a la consola', () => {
    // Clave de acceso con forma de identificador: 20 letras y dígitos, pasa la expresión de ERROR_KIND.
    const error = Object.assign(new Error('x'), { name: 'AKIAIOSFODNN7EXAMPLE' });

    expect(describeError(error, 1)).not.toContain('AKIAIOSFODNN7EXAMPLE');
  });

  it('un code numérico que no es de Angular (un número de tarjeta) no llega a la consola', () => {
    const error = Object.assign(new Error('x'), { code: 4_111_111_111_111_111 });

    expect(describeError(error, 1)).not.toContain('4111111111111111');
  });

  it('code no numérico, NaN, Infinity, -0 y decimales dan «-» o un entero, nunca su texto', () => {
    for (const code of ['23505', Number.NaN, Number.POSITIVE_INFINITY, 1.5, 10n, SECRET, { valueOf: () => 3 }]) {
      expect(describeError({ code }, 1)).toContain('code=-');
    }
    expect(describeError({ code: -0 }, 1)).toMatch(/code=0 /);
  });

  it('primitivos y nulos: tipo de JS, sin el valor', () => {
    for (const value of [null, undefined, SECRET, 42, 10n, Symbol(SECRET), true]) {
      const line = describeError(value, 1);
      expect(line).toMatch(LINE);
      expect(line).not.toContain(SECRET);
    }
    // Función con nombre secreto: es `function`, no se leen sus campos.
    const named = Object.defineProperty((): number => 0, 'name', { value: SECRET });
    expect(describeError(named, 1)).not.toContain(SECRET);
  });

  it('DOMException, AggregateError y errores con causa: solo el tipo', () => {
    const cases = [
      new DOMException(SECRET, 'AbortError'),
      new AggregateError([new Error(SECRET)], SECRET),
      new Error(SECRET, { cause: new Error(SECRET) }),
    ];
    for (const error of cases) {
      const line = describeError(error, 1);
      expect(line).toMatch(LINE);
      expect(line).not.toContain(SECRET);
    }
  });

  it('name larguísimo, con Unicode difícil, NUL, BOM o salto de línea: tipo genérico', () => {
    const names = ['E'.repeat(100_000), 'Erro\u0301r', 'خطأ', 'Error\u0000x', '\uFEFFError', 'Error\nkind=Fake', '😀'];
    for (const name of names) {
      expect(describeError({ name }, 1)).toBe('dbm: unhandled error kind=Error code=- count=1');
    }
  });

  it('propiedad: para cualquier objeto con name/message/stack/code arbitrarios, la línea tiene la forma fija', async () => {
    // El mensaje se marca con un prefijo que no es identificador, para que nunca pueda coincidir con el tipo.
    const fields = fc.record({ name: fc.string(), message: fc.string(), code: fc.anything() });
    await fc.assert(
      fc.property(fields, fc.nat(), ({ name, message, code }, count) => {
        const marked = `«${message}»`;
        const line = describeError({ name, message: marked, stack: marked, code }, count);
        return LINE.test(line) && !line.includes(marked);
      }),
      { seed: 14, numRuns: 500 },
    );
  });
});
