import { TestBed } from '@angular/core/testing';
import { TRANSLOCO_CONFIG, translocoConfig } from '@jsverse/transloco';
import { beforeEach, describe, expect, it } from 'vitest';

import { IcuTranspiler, toMessageValues } from './icu-transpiler';

// Mensajes de prueba: no están en el catálogo porque la pantalla todavía no los usa; ejercitan la sintaxis ICU.
const PLURAL = '{count, plural, one {# tabla} other {# tablas}}';
const NUMBER = '{n, number}';

let transpiler: IcuTranspiler;

/**
 * Formatea un mensaje con el traductor bajo prueba.
 *
 * @param value - Mensaje o valor del catálogo.
 * @param params - Parámetros.
 * @returns Lo que devuelve el traductor.
 */
function transpile(value: unknown, params?: Record<string, unknown>): unknown {
  return transpiler.transpile({ value, params: params ?? {}, translation: {}, key: 'prueba' });
}

beforeEach(() => {
  TestBed.configureTestingModule({
    providers: [{ provide: TRANSLOCO_CONFIG, useValue: translocoConfig({ defaultLang: 'es-AR' }) }, IcuTranspiler],
  });
  transpiler = TestBed.inject(IcuTranspiler);
});

describe('IcuTranspiler', () => {
  it('resuelve plurales ICU con las reglas de es-AR', () => {
    expect(transpile(PLURAL, { count: 1 })).toBe('1 tabla');
    expect(transpile(PLURAL, { count: 12000 })).toBe('12.000 tablas');
    expect(transpile(PLURAL, { count: 0 })).toBe('0 tablas');
  });

  it('formatea números con coma decimal y punto de miles (es-AR), también bigint sin perder dígitos', () => {
    expect(transpile(NUMBER, { n: 12345.5 })).toBe('12.345,5');
    expect(transpile(NUMBER, { n: 12345678901234567890n })).toBe('12.345.678.901.234.567.890');
  });

  it('resuelve select', () => {
    const message = '{env, select, production {PRODUCCIÓN} other {otro}}';

    expect(transpile(message, { env: 'production' })).toBe('PRODUCCIÓN');
    expect(transpile(message, { env: 'staging' })).toBe('otro');
  });

  it('deja un texto sin argumentos igual y trata las etiquetas como texto', () => {
    expect(transpile('DBMigrator')).toBe('DBMigrator');
    expect(transpile('<b>Probá</b> la conexión')).toBe('<b>Probá</b> la conexión');
  });

  it('devuelve sin cambios lo que no es texto', () => {
    const nested = { title: 'DBMigrator' };

    expect(transpile(nested)).toBe(nested);
    expect(transpile(undefined)).toBeUndefined();
  });

  it('falla si falta un parámetro del mensaje, en lugar de mostrar el hueco', () => {
    expect(() => transpile(PLURAL)).toThrow();
  });

  it('falla si el mensaje no es ICU válido', () => {
    expect(() => transpile('{count, plural, one {# tabla}')).toThrow();
  });

  it('al cambiar de idioma formatea con el nuevo y no reutiliza lo del anterior', () => {
    expect(transpile(NUMBER, { n: 12000 })).toBe('12.000');

    transpiler.onLangChanged('en');

    expect(transpile(NUMBER, { n: 12000 })).toBe('12,000');
    expect(transpile(PLURAL, { count: 1 })).toBe('1 tabla');
  });

  it('da el mismo resultado al formatear dos veces el mismo mensaje (caché)', () => {
    expect(transpile(PLURAL, { count: 2 })).toBe('2 tablas');
    expect(transpile(PLURAL, { count: 1 })).toBe('1 tabla');
  });
});

describe('toMessageValues', () => {
  it('acepta texto, números, bigint, booleanos, null, undefined y fechas', () => {
    const date = new Date(0);
    const params = { s: 'a', n: 1, b: 2n, t: true, z: null, u: undefined, d: date };

    expect(toMessageValues(params)).toEqual(params);
  });

  it('sin parámetros devuelve un objeto vacío', () => {
    expect(toMessageValues(undefined)).toEqual({});
  });

  it('rechaza objetos y funciones con el nombre del parámetro', () => {
    expect(() => toMessageValues({ tabla: { name: 'x' } })).toThrow(/tabla/);
    expect(() => toMessageValues({ fn: () => 'x' })).toThrow(TypeError);
  });
});
