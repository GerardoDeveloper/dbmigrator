// Capas que se pueden mutar de a una (001 T034): `make test-mutation LAYER=<capa>` restringe Stryker a la carpeta de esa
// capa y el puntaje a esa capa. La lista sale de scripts/quality-thresholds.ts (las capas con mínimo de mutación), así no
// hay una segunda lista que mantener. Este módulo solo usa módulos de Node: lo cargan stryker.config.mjs y, en el trabajo
// `detect` de nightly.yml, scripts/mutation-layers.ts, que corre sin `npm ci`.
import { join, matchesGlob } from 'node:path';

import { LAYER_THRESHOLDS, type LayerThreshold } from '../quality-thresholds.ts';
import { toPosixPath, walkFiles } from '../tooling/files.ts';

// Glob de inclusión de MUTATE que se reubica en la carpeta de la capa.
const SOURCE_ROOT = 'src/**/';
// Carpeta que recorre `unownedFiles`: todo lo que MUTATE puede incluir vive debajo.
const SOURCE_DIR = 'src';

/**
 * Globs `mutate` de la corrida completa de Stryker, en orden (un «!» al principio excluye). Los usa stryker.config.mjs.
 *
 * Por qué: viven acá y no en stryker.config.mjs para que `unownedFiles` compare las capas con lo mismo que muta Stryker,
 * sin cargar su configuración. Sin los modelos de tla-ts (015 T034): los comprueba `make test-tla` y ninguna prueba de
 * Vitest mataría sus mutantes.
 */
export const MUTATE: readonly string[] = [
  'src/**/*.{ts,mts,cts}',
  '!src/**/*.d.{ts,mts,cts}',
  '!src/**/*.spec.ts',
  '!src/frontend/**',
  '!src/backend/tla-tsTest/**',
];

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
 * Indica si una lista de globs `mutate` incluye una ruta.
 *
 * @param globs - Globs en orden (un «!» al principio excluye).
 * @param path - Ruta relativa a la raíz, con «/».
 * @returns `true` si el último glob que casa con `path` no es una exclusión; `false` si es una exclusión o si ninguno casa.
 *
 * Por qué: como en Stryker, gana el último glob que casa: un «!» posterior vuelve a sacar el archivo.
 * Complejidad: O(g); n = g, globs de la lista.
 */
export function matchesMutate(globs: readonly string[], path: string): boolean {
  let included = false;
  for (const glob of globs) {
    const negated = glob.startsWith('!');
    if (matchesGlob(path, negated ? glob.slice(1) : glob)) {
      included = !negated;
    }
  }
  return included;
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

/**
 * Lista los archivos que la corrida completa muta pero que ninguna capa de `MUTATION_LAYERS` cubre.
 *
 * @param root - Raíz del repositorio.
 * @returns Las rutas relativas con «/», en el orden del recorrido; vacío si todo archivo mutable cae en una capa.
 *
 * Efectos: recorre `src/` bajo `root` (sin `SKIPPED_DIRS`); si no existe, devuelve vacío.
 * Por qué: la matriz nocturna corre una capa por trabajo, así que un archivo fuera de toda capa no lo mutaría nadie y
 * su puntaje no lo vería nadie. Quien llama falla en voz alta nombrándolos: es una sola regla para la corrida completa,
 * la de una capa y la lista de `--ready`, sin excepciones por carpeta.
 * Complejidad: O(f); n = f, archivos de `src/` (por cada uno, una pasada por las capas y sus globs, que son listas fijas).
 * Memoria O(u + p); u = archivos sin capa, p = profundidad del árbol.
 */
export function unownedFiles(root: string): string[] {
  const layerGlobs = MUTATION_LAYERS.map((layer) => layerMutate(MUTATE, layer.layer));
  const unowned: string[] = [];
  for (const file of walkFiles(join(root, SOURCE_DIR))) {
    const path = toPosixPath(root, file);
    if (matchesMutate(MUTATE, path) && !layerGlobs.some((globs) => matchesMutate(globs, path))) {
      unowned.push(path);
    }
  }
  return unowned;
}

/**
 * Texto de falla que nombra los archivos mutables fuera de toda capa.
 *
 * @param files - Rutas devueltas por `unownedFiles`; no vacío.
 * @returns Una línea por archivo y, al final, una línea con cómo corregirlo; todas con «\n» final, listas para stderr o
 * stdout.
 *
 * Complejidad: O(u); n = u, archivos sin capa.
 */
export function unownedMessage(files: readonly string[]): string {
  const known = MUTATION_LAYERS.map((layer) => layer.layer).join(', ');
  const lines = files.map((file) => `FALLA: ${file} se muta pero no está en ninguna capa (${known})\n`);
  return `${lines.join('')}FALLA: sumá la carpeta a una capa de scripts/quality-thresholds.ts o excluila de MUTATE\n`;
}
