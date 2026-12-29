import { ApplicationInitStatus } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TRANSLOCO_TRANSPILER, TranslocoService } from '@jsverse/transloco';
import { firstValueFrom } from 'rxjs';
import { beforeEach, describe, expect, it } from 'vitest';

import { IcuTranspiler } from './icu-transpiler';
import { provideI18n } from './provide-i18n';

let transloco: TranslocoService;

beforeEach(async () => {
  document.documentElement.lang = 'es-AR';
  TestBed.configureTestingModule({ providers: [provideI18n()] });
  await TestBed.inject(ApplicationInitStatus).donePromise;
  transloco = TestBed.inject(TranslocoService);
});

describe('provideI18n', () => {
  it('arranca en es-AR con el catálogo ya cargado', () => {
    expect(transloco.getActiveLang()).toBe('es-AR');
    expect(transloco.translate('app.title')).toBe('DBMigrator');
  });

  it('usa el traductor ICU y no el de Transloco por defecto', () => {
    expect(TestBed.inject(TRANSLOCO_TRANSPILER)).toBeInstanceOf(IcuTranspiler);
    expect(transloco.getAvailableLangs()).toEqual(['es-AR', 'en']);
  });

  it('en inglés, una clave sin traducir muestra la de es-AR y <html lang> sigue al idioma', async () => {
    transloco.setActiveLang('en');
    await firstValueFrom(transloco.load('en'));

    expect(await firstValueFrom(transloco.selectTranslate('app.title'))).toBe('DBMigrator');
    expect(document.documentElement.lang).toBe('en');
  });
});
