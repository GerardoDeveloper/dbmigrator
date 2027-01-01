// Capas que se pueden mutar de a una (001 T034): `make test-mutation LAYER=<capa>` restringe Stryker a la carpeta de esa
// capa y el puntaje a esa capa. La lista sale de scripts/quality-thresholds.ts (las capas con mínimo de mutación), así no
// hay una segunda lista que mantener. Este módulo solo usa módulos de Node: lo cargan stryker.config.mjs y, en el trabajo
// `detect` de nightly.yml, scripts/mutation-layers.ts, que corre sin `npm ci`.
import { type Dirent, globSync } from 'node:fs';
import { join, matchesGlob, relative, sep } from 'node:path';

import { LAYER_THRESHOLDS, type LayerThreshold } from '../quality-thresholds.ts';

// Glob de inclusión de MUTATE que se reubica en la carpeta de la capa.
const SOURCE_ROOT = 'src/**/';
// Carpetas que Stryker no recorre nunca, en ninguna profundidad (ALWAYS_IGNORE de su ProjectReader).
const STRYKER_ALWAYS_IGNORED: ReadonlySet<string> = new Set(['node_modules', '.git']);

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
 * Lista los archivos que Stryker muta con unos globs `mutate`, con la misma semántica que Stryker.
 *
 * @param root - Raíz del repositorio (el directorio desde el que corre Stryker).
 * @param globs - Globs `mutate` en orden (un «!» al principio excluye; gana el último que casa, ver `matchesMutate`).
 * @returns Las rutas relativas a `root`, con «/» y ordenadas; vacío si ninguna casa o si `root` no existe.
 *
 * Efectos: recorre el sistema de archivos bajo `root` con `fs.globSync`.
 * Por qué: es la única forma de listar archivos mutables del módulo, así la lista de capas, los archivos sin capa y la
 * completitud del reporte ven lo mismo que muta Stryker. Como Stryker, cuenta toda entrada que no es carpeta (también
 * un enlace simbólico) y entra en dist, coverage o target; solo saltea `STRYKER_ALWAYS_IGNORED`. Sus `ignorePatterns`
 * (stryker.config.mjs) no se aplican: un archivo de más hace fallar en voz alta, uno de menos pasaría en silencio.
 * Complejidad: O(e·g + f log f); n = e entradas recorridas bajo `root`, g globs, f archivos que casan.
 * Memoria O(f).
 */
export function mutatedFiles(root: string, globs: readonly string[]): string[] {
  const includes = globs.filter((glob) => !glob.startsWith('!'));
  const entries = globSync(includes, {
    cwd: root,
    withFileTypes: true,
    /**
     * Indica si el recorrido de `mutatedFiles` saltea una entrada y no baja a ella.
     *
     * @param entry - Entrada del directorio que `globSync` está por recorrer.
     * @returns `true` si el nombre de la entrada está en `STRYKER_ALWAYS_IGNORED`; `false` en otro caso.
     *
     * Por qué: así el recorrido no entra en `node_modules` ni en `.git`, igual que Stryker, y la lista de archivos
     * coincide con la que muta.
     */
    exclude: (entry: Dirent) => STRYKER_ALWAYS_IGNORED.has(entry.name),
  });
  const files = new Set<string>();
  for (const entry of entries) {
    const path = relative(root, join(entry.parentPath, entry.name)).split(sep).join('/');
    if (!entry.isDirectory() && matchesMutate(globs, path)) {
      files.add(path);
    }
  }
  return [...files].sort();
}

/**
 * Indica si una capa tiene al menos un archivo que Stryker mutaría en la corrida de esa capa.
 *
 * @param root - Raíz del repositorio.
 * @param threshold - Capa de `MUTATION_LAYERS`.
 * @returns `true` si `mutatedFiles` con los globs de la capa no está vacío.
 * @throws {Error} Si la capa no tiene mutación (ver `layerMutate`).
 *
 * Efectos: recorre el sistema de archivos bajo `root` con `mutatedFiles`.
 * Complejidad: la de `mutatedFiles` sobre la carpeta de la capa.
 */
export function hasMutableFiles(root: string, threshold: LayerThreshold): boolean {
  return mutatedFiles(root, layerMutate(MUTATE, threshold.layer)).length > 0;
}

/**
 * Lista los archivos que la corrida completa muta pero que ninguna capa de `MUTATION_LAYERS` cubre.
 *
 * @param root - Raíz del repositorio.
 * @returns Las rutas relativas con «/», ordenadas; vacío si todo archivo mutable cae en una capa.
 *
 * Efectos: recorre `root` con `mutatedFiles`.
 * Por qué: la matriz nocturna corre una capa por trabajo, así que un archivo fuera de toda capa no lo mutaría nadie y
 * su puntaje no lo vería nadie. Quien llama falla en voz alta nombrándolos: es una sola regla para la corrida completa,
 * la de una capa y la lista de `--ready`, sin excepciones por carpeta.
 * Complejidad: la de `mutatedFiles` más O(f); n = f, archivos que muta la corrida completa (por cada uno, una pasada por
 * las capas y sus globs, que son listas fijas).
 */
export function unownedFiles(root: string): string[] {
  const layerGlobs = MUTATION_LAYERS.map((layer) => layerMutate(MUTATE, layer.layer));
  return mutatedFiles(root, MUTATE).filter((path) => !layerGlobs.some((globs) => matchesMutate(globs, path)));
}

/**
 * Texto de falla que nombra los archivos mutables fuera de toda capa.
 *
 * @param files - Rutas devueltas por `unownedFiles`; no vacío.
 * @returns Una línea por archivo y, al final, una línea con cómo corregirlo; todas terminadas en salto de línea, listas para stderr o
 * stdout.
 *
 * Complejidad: O(u); n = u, archivos sin capa.
 */
export function unownedMessage(files: readonly string[]): string {
  const known = MUTATION_LAYERS.map((layer) => layer.layer).join(', ');
  const lines = files.map((file) => `FALLA: ${file} se muta pero no está en ninguna capa (${known})\n`);
  return `${lines.join('')}FALLA: sumá la carpeta a una capa de scripts/quality-thresholds.ts o excluila de MUTATE\n`;
}
