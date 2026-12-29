// Configuración de i18n del renderer (010 T002, NC-010.4, FR-003): Transloco con el catálogo único de
// `src/backend/shared/i18n/`, mensajes ICU por `IcuTranspiler`, `es-AR` por defecto y el inglés preparado. Sin
// `@angular/localize`.
import {
  DOCUMENT,
  DestroyRef,
  inject,
  isDevMode,
  provideAppInitializer,
  type EnvironmentProviders,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslocoService, provideTransloco, provideTranslocoTranspiler } from '@jsverse/transloco';
import { firstValueFrom } from 'rxjs';

import { AVAILABLE_LANGS, CatalogLoader, DEFAULT_LANG } from './catalog-loader';
import { IcuTranspiler } from './icu-transpiler';

/**
 * Carga el catálogo por defecto antes del primer dibujo y mantiene `lang` de `<html>` igual al idioma activo, para que
 * el lector de pantalla pronuncie con el idioma correcto (WCAG 3.1.1).
 *
 * Porqué antes del primer dibujo: sin catálogo, la pantalla mostraría claves en vez de textos.
 * Errores: si el catálogo por defecto no carga, la promesa se rechaza y el arranque falla; no se dibuja una pantalla
 * sin textos.
 * Efectos: se suscribe a `langChanges$` y copia cada idioma en `lang` del `<html>`. La suscripción se corta al destruirse
 * la app.
 *
 * @returns La promesa de la carga del catálogo por defecto.
 */
function startI18n(): Promise<unknown> {
  const transloco = inject(TranslocoService);
  const root = inject(DOCUMENT).documentElement;
  transloco.langChanges$.pipe(takeUntilDestroyed(inject(DestroyRef))).subscribe((lang) => {
    root.lang = lang;
  });
  return firstValueFrom(transloco.load(DEFAULT_LANG));
}

/**
 * Proveedores de i18n para `bootstrapApplication`.
 *
 * Contrato: `es-AR` es el idioma por defecto y el de respaldo. Con el idioma activo sin una clave, se muestra la de
 * `es-AR` (`fallbackLang`): el inglés puede quedar incompleto en v1 sin dejar la pantalla vacía.
 * Porqué el mismo idioma de respaldo: NC-010.2 fija el español como idioma base del producto.
 * Efectos: registra el cargador de catálogos, el transpilador ICU y el inicializador de `startI18n`. En desarrollo,
 * Transloco avisa en la consola de una clave que falta en el idioma activo y en el de respaldo; la prueba web corre en
 * desarrollo y falla con ese aviso.
 *
 * @returns Los proveedores.
 */
export function provideI18n(): EnvironmentProviders[] {
  return [
    ...provideTransloco({
      config: {
        availableLangs: [...AVAILABLE_LANGS],
        defaultLang: DEFAULT_LANG,
        fallbackLang: DEFAULT_LANG,
        reRenderOnLangChange: true,
        prodMode: !isDevMode(),
        missingHandler: { useFallbackTranslation: true },
      },
      loader: CatalogLoader,
    }),
    provideTranslocoTranspiler(IcuTranspiler),
    provideAppInitializer(startI18n),
  ];
}
