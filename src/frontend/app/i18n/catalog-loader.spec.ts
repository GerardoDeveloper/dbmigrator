import { IntlMessageFormat } from 'intl-messageformat';
import { describe, expect, it } from 'vitest';

import { AVAILABLE_LANGS, CatalogLoader, DEFAULT_LANG } from './catalog-loader';

/**
 * Recorre un catálogo y devuelve sus mensajes con la clave plana.
 *
 * @param node - Catálogo o rama.
 * @param prefix - Clave de la rama.
 * @returns Pares clave → mensaje.
 */
function messages(node: unknown, prefix = ''): [string, unknown][] {
  if (typeof node !== 'object' || node === null) {
    return [[prefix, node]];
  }
  return Object.entries(node).flatMap(([key, child]) => messages(child, prefix === '' ? key : `${prefix}.${key}`));
}

/**
 * Indica si un valor del catálogo es un mensaje ICU que se puede compilar.
 *
 * @param message - Valor del catálogo.
 * @param lang - Idioma del catálogo.
 * @returns `true` si es texto y compila.
 */
function isIcu(message: unknown, lang: string): boolean {
  if (typeof message !== 'string') {
    return false;
  }
  try {
    new IntlMessageFormat(message, lang);
    return true;
  } catch {
    return false;
  }
}

describe('CatalogLoader', () => {
  const loader = new CatalogLoader();

  it('es-AR es el idioma por defecto y el inglés está preparado', () => {
    expect(DEFAULT_LANG).toBe('es-AR');
    expect(AVAILABLE_LANGS).toEqual(['es-AR', 'en']);
  });

  it('carga el catálogo es-AR con el texto de la pantalla actual', async () => {
    const catalog = await loader.getTranslation('es-AR');

    expect(messages(catalog)).toContainEqual(['app.title', 'DBMigrator']);
  });

  it('carga el catálogo en, que existe sin traducciones inventadas', async () => {
    expect(await loader.getTranslation('en')).toEqual({});
  });

  it('rechaza un idioma sin catálogo', async () => {
    await expect(loader.getTranslation('pt-BR')).rejects.toThrow(RangeError);
  });

  it.each(AVAILABLE_LANGS)('todos los mensajes de %s son texto ICU válido', async (lang) => {
    const invalid = messages(await loader.getTranslation(lang)).filter(([, message]) => !isIcu(message, lang));

    expect(invalid.map(([key]) => key)).toEqual([]);
  });
});
