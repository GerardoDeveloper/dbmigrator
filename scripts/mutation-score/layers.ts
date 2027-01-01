// Capas que se pueden mutar de a una (001 T034): `make test-mutation LAYER=<capa>` restringe Stryker a la carpeta de esa
// capa y el puntaje a esa capa. La lista sale de scripts/quality-thresholds.ts (las capas con mínimo de mutación), así no
// hay una segunda lista que mantener. Este módulo solo usa módulos de Node: lo cargan stryker.config.mjs y, en el trabajo
// `detect` de nightly.yml, scripts/mutation-layers.ts, que corre sin `npm ci`.
import { join } from 'node:path';

import { LAYER_THRESHOLDS, type LayerThreshold } from '../quality-thresholds.ts';
import { toPosixPath, walkFiles } from '../tooling/files.ts';

// Glob de inclusión de stryker.config.mjs que se reubica en la carpeta de la capa.
const SOURCE_ROOT = 'src/**/';

/** Capas con mínimo de mutación en §16.8 o NC-001.16, en el orden de `LAYER_THRESHOLDS`. El renderer no está. */
export const MUTATION_LAYERS: readonly LayerThreshold[] = LAYER_THRESHOLDS.filter(
  (threshold) => threshold.mutation !== undefined,
);

/**
 * Indica si Stryker debe mutar un archivo, según la configuración del repositorio.
 *
 * @param file - Ruta del archivo.
 * @returns `true` para `.ts`, `.mts` y `.cts` que no son declaraciones (`.d.ts`) ni pruebas (`.spec.ts`).
 *
 * Por qué: debe coincidir con stryker.config.mjs. Si no coincide, `mutation-score` marcaría archivos que
 * Stryker nunca mutó como faltantes.
 */
export function isMutatedSource(file: string): boolean {
  return /\.[mc]?ts$/.test(file) && !/\.d\.[mc]?ts$/.test(file) && !file.endsWith('.spec.ts');
}

/**
 * Obtiene la carpeta de una capa a partir de su glob de §16.8.
 *
 * @param threshold - Umbral de la capa, con su glob.
 * @returns La carpeta con «/» final, por ejemplo `src/backend/domain/`.
 */
export function layerPrefix(threshold: LayerThreshold): string {
  return threshold.glob.replace('**', '');
}

/**
 * Busca una capa que se puede mutar por su nombre.
 *
 * @param name - Nombre exacto de la capa (`lib`, `domain`…).
 * @returns El umbral de la capa.
 * @throws {Error} Si `name` no es una de `MUTATION_LAYERS` (también el renderer, que no tiene mínimo de mutación).
 *
 * Complejidad: O(k); n = k, capas de `LAYER_THRESHOLDS` (una lista fija).
 */
export function mutationLayer(name: string): LayerThreshold {
  const threshold = MUTATION_LAYERS.find((candidate) => candidate.layer === name);
  if (threshold === undefined) {
    const known = MUTATION_LAYERS.map((candidate) => candidate.layer).join(', ');
    throw new Error(`«${name}» no es una capa con mutación (${known})`);
  }
  return threshold;
}

/**
 * Restringe los globs `mutate` de Stryker a una capa, con las mismas exclusiones.
 *
 * @param globs - Globs `mutate` del repositorio, en orden (un «!» al principio excluye).
 * @param name - Nombre de la capa (ver `mutationLayer`).
 * @returns Los mismos globs, con cada inclusión de `SOURCE_ROOT` reubicada en la carpeta de la capa.
 * @throws {Error} Si la capa no existe, o si una inclusión no empieza con `SOURCE_ROOT`: no se sabría cómo restringirla, y
 * dejarla igual mutaría archivos de otras capas.
 *
 * Complejidad: O(g); n = g, globs de `mutate`.
 */
export function layerMutate(globs: readonly string[], name: string): string[] {
  const prefix = layerPrefix(mutationLayer(name));
  return globs.map((glob) => {
    if (glob.startsWith('!')) {
      return glob;
    }
    if (!glob.startsWith(SOURCE_ROOT)) {
      throw new Error(`el glob «${glob}» de stryker.config.mjs no empieza en ${SOURCE_ROOT}`);
    }
    return `${prefix}**/${glob.slice(SOURCE_ROOT.length)}`;
  });
}

/**
 * Indica si una capa tiene al menos un archivo que Stryker mutaría.
 *
 * @param root - Raíz del repositorio.
 * @param threshold - Capa.
 * @returns `true` en cuanto encuentra un archivo con `isMutatedSource`; `false` si la carpeta no existe o no tiene ninguno.
 *
 * Efectos: recorre la carpeta de la capa.
 * Complejidad: O(f); n = f, archivos de la carpeta; corta en el primero mutable.
 */
export function hasMutableFiles(root: string, threshold: LayerThreshold): boolean {
  for (const file of walkFiles(join(root, layerPrefix(threshold)))) {
    if (isMutatedSource(toPosixPath(root, file))) {
      return true;
    }
  }
  return false;
}
