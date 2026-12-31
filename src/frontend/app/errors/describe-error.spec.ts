import { describe, expect, it } from 'vitest';

import { describeError } from './describe-error';

// Texto que imita lo que un error podría citar: una ruta, una fila y un secreto.
const SENSITIVE = '/home/ana/clientes.csv fila 42 password=hunter2';

describe('describeError', () => {
  it('da el tipo, el código y la cuenta, sin el mensaje ni la pila', () => {
    const line = describeError(new TypeError(SENSITIVE), 3);

    expect(line).toBe('dbm: unhandled error kind=TypeError code=- count=3');
    expect(line).not.toContain('hunter2');
  });

  it('incluye el código numérico de los errores de Angular', () => {
    const error = Object.assign(new Error(SENSITIVE), { code: 100 });

    expect(describeError(error, 1)).toBe('dbm: unhandled error kind=Error code=100 count=1');
  });

  it.each<[string, unknown, string]>([
    ['un texto lanzado', SENSITIVE, 'string'],
    ['undefined', undefined, 'undefined'],
    ['null', null, 'object'],
    ['un número', 7, 'number'],
  ])('con %s da solo su typeof', (_name, value, kind) => {
    const line = describeError(value, 1);

    expect(line).toBe(`dbm: unhandled error kind=${kind} code=- count=1`);
  });

  it.each<[string, unknown]>([
    ['un name con espacios y datos', SENSITIVE],
    ['un name larguísimo', 'A'.repeat(41)],
    ['un name que no es texto', 12],
    ['un name vacío', ''],
  ])('con %s usa Error en lugar del name', (_name, name) => {
    const error = Object.assign(new Error('x'), { name });

    expect(describeError(error, 1)).toContain('kind=Error ');
  });

  it.each<[string, unknown]>([
    ['un código de texto', 'ERR /home/ana'],
    ['un código decimal', 1.5],
    ['un código fuera de rango', Number.MAX_VALUE],
  ])('con %s no copia el código', (_name, code) => {
    const error = Object.assign(new Error('x'), { code });

    expect(describeError(error, 1)).toContain('code=- ');
  });

  it('un objeto cualquiera sin name da Error', () => {
    expect(describeError({ message: SENSITIVE }, 1)).toBe('dbm: unhandled error kind=Error code=- count=1');
  });
});
