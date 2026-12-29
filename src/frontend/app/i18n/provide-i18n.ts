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
 * Carga el catálogo por defecto antes del primer dibujo y mantiene `lang` de <html> igual al idioma activo, para que
 * el lector de pantalla pronuncie con el idioma correcto (WCAG 3.1.1).
 *
 * @returns La promesa de la carga del catálogo por defecto.
 * Efectos: se suscribe a los cambios de idioma hasta que se destruye la app.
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
 * Con el idioma activo sin una clave, se muestra la de `es-AR` (`fallbackLang`): el inglés puede quedar incompleto en
 * v1 sin dejar la pantalla vacía. En desarrollo, una clave faltante en todos los catálogos se avisa en la consola, y
 * la prueba web la ve.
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
