import en from '@shared/i18n/en.json';
import esAR from '@shared/i18n/es-AR.json';
import { describe, expect, it } from 'vitest';

/**
 * Hojas de un catálogo como pares ruta → valor (`errors.boot.title`), en orden de recorrido.
 *
 * @param node - Catálogo o subárbol.
 * @param prefix - Ruta del subárbol.
 * @returns Los pares.
 * Complejidad: O(k); k = claves del catálogo.
 */
function leaves(node: unknown, prefix = ''): [string, unknown][] {
  if (typeof node !== 'object' || node === null) {
    return [[prefix, node]];
  }
  return Object.entries(node).flatMap(([key, value]) => leaves(value, prefix === '' ? key : `${prefix}.${key}`));
}

/**
 * Rutas de las hojas.
 *
 * @param catalog - Catálogo.
 * @returns Las rutas.
 * Complejidad: O(k); k = claves del catálogo.
 */
function keys(catalog: unknown): string[] {
  return leaves(catalog).map(([path]) => path);
}

describe('catálogos de i18n', () => {
  // NC-010.2: es-AR es el único idioma de v1 y en.json queda preparado (vacío o incompleto); lo que falta cae en es-AR.
  // Lo que no puede pasar es que en.json tenga una clave que es-AR no tiene: sería un texto sin fuente.
  it('en no tiene claves que es-AR no tenga', () => {
    const source = new Set(keys(esAR));

    expect(keys(en).filter((key) => !source.has(key))).toEqual([]);
  });

  it.each([
    ['es-AR', esAR],
    ['en', en],
  ])('todas las hojas de %s son textos no vacíos', (_lang, catalog) => {
    const invalid = leaves(catalog).filter(([, value]) => typeof value !== 'string' || value.trim() === '');

    expect(invalid).toEqual([]);
  });
});
