// Cargador de catálogos de Transloco (010 T002, NC-010.4). Los catálogos viven en `src/backend/shared/i18n/`, la fuente
// única de textos que comparten la UI, los reportes y la ayuda. Se importan como módulos: el empaquetador los incluye
// en la app (cada idioma en su propio trozo), así no hay peticiones a otros orígenes y la app funciona sin conexión.
import { Injectable } from '@angular/core';
import type { Translation, TranslocoLoader } from '@jsverse/transloco';

/** Idioma por defecto de la interfaz (NC-010.2). */
export const DEFAULT_LANG = 'es-AR';

// Idioma → importación de su catálogo, la única fuente de qué idiomas hay. Cada `import()` es un trozo aparte que se
// pide solo si se usa ese idioma.
const CATALOGS: ReadonlyMap<string, () => Promise<Translation>> = new Map([
  [DEFAULT_LANG, async (): Promise<Translation> => (await import('@shared/i18n/es-AR.json')).default],
  ['en', async (): Promise<Translation> => (await import('@shared/i18n/en.json')).default],
]);

/**
 * Idiomas con catálogo, en el orden de `CATALOGS`, de donde salen: agregar un catálogo lo agrega acá. El inglés está
 * preparado: su catálogo existe, sin traducciones todavía (FR-003).
 */
export const AVAILABLE_LANGS: readonly string[] = [...CATALOGS.keys()];

/**
 * Cargador de Transloco que lee los catálogos empaquetados.
 *
 * Patrón: ninguno. `TranslocoLoader` ya es el puerto que hace falta, así que la clase lo implementa directo.
 * Contrato: entrega un catálogo por idioma de `AVAILABLE_LANGS`. Un idioma fuera de esa lista se rechaza sin tocar la red.
 * Porqué `import()` dinámico: cada catálogo es un trozo aparte, que el empaquetador incluye y la app carga solo si se
 * usa ese idioma.
 */
@Injectable()
export class CatalogLoader implements TranslocoLoader {
  /**
   * Devuelve el catálogo de un idioma.
   *
   * Efectos: carga el trozo del idioma (un `import()` del empaquetado, sin pedidos de red) la primera vez; después,
   * el navegador ya lo tiene.
   *
   * @param lang - Idioma pedido.
   * @returns El catálogo.
   * @throws {RangeError} (como rechazo de la promesa) Si el idioma no tiene catálogo.
   */
  getTranslation(lang: string): Promise<Translation> {
    const load = CATALOGS.get(lang);
    if (load === undefined) {
      return Promise.reject(new RangeError(`El idioma ${lang} no tiene catálogo`));
    }
    return load();
  }
}
