// Pruebas adversariales del traductor ICU y de su integración con Transloco (010 T002, NC-010.2, NC-010.4).
import { ApplicationInitStatus, Injectable } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  TRANSLOCO_CONFIG,
  TRANSLOCO_LOADER,
  TranslocoService,
  type Translation,
  type TranslocoLoader,
} from '@jsverse/transloco';
import { firstValueFrom } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { IcuTranspiler } from './icu-transpiler';
import { provideI18n } from './provide-i18n';

const ES_AR = 'es-AR';

/**
 * Crea el traductor con es-AR como idioma por defecto.
 *
 * @returns El traductor.
 */
function makeTranspiler(): IcuTranspiler {
  TestBed.configureTestingModule({
    providers: [{ provide: TRANSLOCO_CONFIG, useValue: { defaultLang: ES_AR } }, IcuTranspiler],
  });
  return TestBed.inject(IcuTranspiler);
}

/**
 * Formatea un mensaje con el traductor.
 *
 * @param transpiler - Traductor.
 * @param value - Mensaje ICU.
 * @param params - Parámetros.
 * @returns El texto.
 */
function fmt(transpiler: IcuTranspiler, value: string, params: Record<string, unknown>): unknown {
  return transpiler.transpile({ value, params, translation: {}, key: 'k' });
}

describe('IcuTranspiler (adversarial)', () => {
  it('un argumento simple {n} da el mismo texto con bigint que con number', () => {
    // Un conteo de filas llega como bigint (sin Number()); su texto no debe depender del tipo con que llega.
    const transpiler = makeTranspiler();
    expect(fmt(transpiler, '{n} filas', { n: 1234567n })).toBe(fmt(transpiler, '{n} filas', { n: 1234567 }));
    expect(fmt(transpiler, '{n, number} filas', { n: 1234567n })).toBe('1.234.567 filas');
  });

  it('bigint enorme en {n, number} conserva todos los dígitos', () => {
    const transpiler = makeTranspiler();
    expect(fmt(transpiler, '{n, number}', { n: 18446744073709551615n })).toBe('18.446.744.073.709.551.615');
  });

  it('un parámetro llamado __proto__ se formatea con su valor, no con Object.prototype', () => {
    // Seguridad: los parámetros pueden venir de JSON (nombre de tabla, columna). JSON.parse crea __proto__ como propio.
    const transpiler = makeTranspiler();
    const params = JSON.parse('{"__proto__":"x"}') as Record<string, unknown>;
    expect(fmt(transpiler, 'Hola {__proto__}', params)).toBe('Hola x');
  });

  it('un parámetro faltante con nombre de Object.prototype (constructor) falla como faltante', () => {
    // Contrato: un parámetro faltante lanza el error de intl-messageformat, no muestra el código de una función.
    const transpiler = makeTranspiler();
    expect(() => fmt(transpiler, 'Tabla {constructor}', {})).toThrow(/constructor/);
  });

  it('valores con HTML, NUL, BOM, RTL y emoji pasan como texto literal', () => {
    const transpiler = makeTranspiler();
    const hard = '<img src=x onerror=alert(1)>\u0000\uFEFF\u202Eabc 👩🏽‍💻 e\u0301';
    expect(fmt(transpiler, 'Tabla {t}', { t: hard })).toBe(`Tabla ${hard}`);
  });

  it('-0, NaN e ±Infinity no rompen un plural', () => {
    const transpiler = makeTranspiler();
    const msg = '{n, plural, =0 {ninguna} one {# fila} other {# filas}}';
    expect(fmt(transpiler, msg, { n: -0 })).toBe('ninguna');
    expect(fmt(transpiler, msg, { n: Number.NaN })).toBe('NaN filas');
    expect(fmt(transpiler, msg, { n: Number.POSITIVE_INFINITY })).toBe('∞ filas');
  });
});

// Cargador que falla para un idioma y sirve un catálogo mínimo para el resto.
@Injectable()
class FailingEnLoader implements TranslocoLoader {
  /**
   * Devuelve el catálogo o rechaza para `en`.
   *
   * @param lang - Idioma.
   * @returns El catálogo.
   */
  getTranslation(lang: string): Promise<Translation> {
    if (lang === 'en') {
      return Promise.reject(new Error('disco ilegible'));
    }
    return Promise.resolve({ app: { title: 'DBMigrator' }, rows: '{n, plural, one {# fila} other {# filas}}' });
  }
}

describe('provideI18n (adversarial)', () => {
  it('si falla el catálogo en, <html lang> coincide con el idioma que realmente se muestra', async () => {
    // WCAG 3.1.1: si se muestra es-AR por fallback, el lector de pantalla no puede leerlo como inglés.
    TestBed.configureTestingModule({
      providers: [provideI18n(), { provide: TRANSLOCO_LOADER, useClass: FailingEnLoader }],
    });
    await TestBed.inject(ApplicationInitStatus).donePromise;
    const transloco = TestBed.inject(TranslocoService);

    transloco.setActiveLang('en');
    const shown = await firstValueFrom(transloco.selectTranslate<string>('rows', { n: 2 }));

    expect(shown).toBe('2 filas');
    expect(document.documentElement.lang).toBe(transloco.getActiveLang());
    expect(transloco.getActiveLang()).toBe(ES_AR);
  });

  it('en inglés con catálogo vacío, un mensaje ICU de es-AR se formatea con sus parámetros', async () => {
    TestBed.configureTestingModule({ providers: [provideI18n()] });
    await TestBed.inject(ApplicationInitStatus).donePromise;
    const transloco = TestBed.inject(TranslocoService);
    transloco.setTranslationKey('rows', '{n, plural, one {# fila} other {# filas}}', { lang: ES_AR });

    transloco.setActiveLang('en');
    await firstValueFrom(transloco.load('en'));

    expect(transloco.translate('rows', { n: 1 })).toBe('1 fila');
    expect(transloco.translate('rows', { n: 3 })).toBe('3 filas');
  });
});
