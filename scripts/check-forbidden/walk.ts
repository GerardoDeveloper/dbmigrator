// Archivos que revisa check:forbidden: los sueltos de la raíz (configuraciones) y los de src/, tests/ y scripts/.
// Los enlaces simbólicos se siguen si apuntan dentro del repositorio (se informan con la ruta del enlace); uno roto o
// que sale del repositorio es una violación, porque su contenido entra al build sin que nadie lo revise. Una carpeta
// que se contiene a sí misma por un enlace se recorre una sola vez por rama (sin ciclos).
import { readdirSync, realpathSync, statSync, type Dirent } from 'node:fs';
import { join, sep } from 'node:path';

import { SKIPPED_DIRS, toPosixPath } from '../tooling/files.ts';
import { fileReporter } from './rules.ts';
import type { Report } from './types.ts';

// documentation/, .specify/, spikes/ e infra/ no son código del producto.
const SCANNED_DIRS: ReadonlySet<string> = new Set(['src', 'tests', 'scripts']);
// CI, contenedores e infraestructura: arman peticiones (curl, wget, acciones), así que pasan por la regla de privacidad
// (015 T026), y solo por ella.
const REQUEST_TEXT_DIRS: ReadonlySet<string> = new Set(['.github', '.devcontainer', 'docker', 'infra']);

/** Estado del recorrido: raíz, destino de las violaciones y carpetas de la rama actual. */
interface WalkContext {
  /** Raíz del repositorio, tal como la pasó el CLI. */
  readonly root: string;
  /** Raíz con los enlaces resueltos; se compara contra ella para saber si algo sale del repositorio. */
  readonly realRoot: string;
  readonly report: Report;
  /**
   * Carpetas reales de la rama que se está recorriendo. Un enlace a una de ellas cerraría un ciclo, así
   * que no se vuelve a entrar.
   */
  readonly branch: Set<string>;
}

/** Lo que es una entrada: archivo, carpeta o nada revisable (enlace roto, otro tipo). */
type Target = 'file' | 'dir' | undefined;

/**
 * Indica si una ruta real queda dentro de la raíz del repositorio.
 *
 * @param context - Estado del recorrido, con la raíz real.
 * @param real - Ruta ya resuelta (sin enlaces).
 * @returns `true` si `real` es la raíz o está debajo de ella.
 */
const insideRoot = (context: WalkContext, real: string): boolean =>
  real === context.realRoot || real.startsWith(context.realRoot + sep);

/**
 * Lista las entradas de un directorio, ordenadas por nombre para que el informe sea estable.
 *
 * @param dir - Ruta del directorio.
 * @returns Las entradas con su tipo. Vacío si el directorio no se puede leer.
 *
 * Por qué: una raíz que no existe (por ejemplo, `tests/` antes de crearla) no es un error del repositorio.
 */
function sortedEntries(dir: string): Dirent[] {
  try {
    return readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  } catch {
    // Una raíz que no existe (por ejemplo, tests/ todavía sin crear) no aporta archivos.
    return [];
  }
}

/**
 * Resuelve un enlace simbólico y dice qué apunta. Informa si está roto o sale del repositorio.
 *
 * @param context - Estado del recorrido.
 * @param link - Ruta del enlace.
 * @returns `'dir'` o `'file'` según lo que apunte; `undefined` si está roto, sale del repositorio o no es ni
 * archivo ni carpeta.
 *
 * Efectos: informa `symlink-outside-repo` con `context.report`.
 * Por qué: lo que apunta fuera del repositorio entra al build sin que el control lo revise.
 */
function linkTarget(context: WalkContext, link: string): Target {
  let real: string;
  try {
    real = realpathSync(link);
  } catch {
    real = '';
  }
  if (real === '' || !insideRoot(context, real)) {
    fileReporter(toPosixPath(context.root, link), context.report)('symlink-outside-repo', 1);
    return undefined;
  }
  const stats = statSync(real);
  if (stats.isDirectory()) {
    return 'dir';
  }
  return stats.isFile() ? 'file' : undefined;
}

/**
 * Clasifica una entrada del directorio, siguiendo los enlaces simbólicos.
 *
 * @param context - Estado del recorrido.
 * @param entry - Entrada leída con su tipo.
 * @param full - Ruta completa de la entrada.
 * @returns `'file'`, `'dir'` o `undefined` si no es revisable.
 */
function entryTarget(context: WalkContext, entry: Dirent, full: string): Target {
  if (entry.isSymbolicLink()) {
    return linkTarget(context, full);
  }
  if (entry.isDirectory()) {
    return 'dir';
  }
  return entry.isFile() ? 'file' : undefined;
}

/**
 * Recorre una carpeta en profundidad y emite sus archivos revisables.
 *
 * @param context - Estado del recorrido. Su `branch` se completa mientras dura la visita.
 * @param dir - Carpeta a recorrer.
 * @yields Cada ruta de archivo revisable de la carpeta, en orden por nombre.
 * @returns Un generador con las rutas de los archivos, en orden estable.
 *
 * Efectos: lee el sistema de archivos. Una carpeta ya presente en la rama actual se omite (ciclo por enlace).
 * Las carpetas de `SKIPPED_DIRS` no se entran.
 */
function* walkDir(context: WalkContext, dir: string): Generator<string> {
  const real = realpathSync(dir);
  if (context.branch.has(real)) {
    return;
  }
  context.branch.add(real);
  for (const entry of sortedEntries(dir)) {
    const full = join(dir, entry.name);
    const target = entryTarget(context, entry, full);
    if (target === 'file') {
      yield full;
    } else if (target === 'dir' && !SKIPPED_DIRS.has(entry.name)) {
      yield* walkDir(context, full);
    }
  }
  context.branch.delete(real);
}

/**
 * Emite los archivos de una entrada de la raíz, solo si es un archivo o una carpeta de `SCANNED_DIRS`.
 *
 * @param context - Estado del recorrido.
 * @param entry - Entrada de la raíz.
 * @yields Cada ruta revisable de esa entrada. No emite nada para el resto de la raíz.
 * @returns Un generador con las rutas revisables de esa entrada. Vacío para el resto de la raíz.
 *
 * Por qué: los archivos sueltos de la raíz (configuraciones) se revisan; las demás carpetas no son código del
 * producto y se dejan fuera.
 */
function* rootEntry(context: WalkContext, entry: Dirent): Generator<string> {
  const full = join(context.root, entry.name);
  if (SKIPPED_DIRS.has(entry.name) || (entry.isDirectory() && !SCANNED_DIRS.has(entry.name))) {
    return;
  }
  const target = entryTarget(context, entry, full);
  if (target === 'file') {
    yield full;
  } else if (target === 'dir' && SCANNED_DIRS.has(entry.name)) {
    yield* walkDir(context, full);
  }
}

/**
 * Emite, en orden estable, las rutas de los archivos que revisa check:forbidden.
 *
 * @param root - Raíz absoluta del repositorio.
 * @param report - Destino de las violaciones de enlaces (roto o fuera del repositorio).
 * @yields Cada ruta absoluta de un archivo revisable, en orden estable.
 * @returns Un generador de rutas absolutas. Es perezoso: no recorre más de lo que se consume.
 *
 * Efectos: lee el árbol y resuelve enlaces. Complejidad: O(f log e), f = entradas de las carpetas recorridas
 * y e = entradas de la carpeta más grande, porque cada carpeta se ordena antes de recorrerla. Cada entrada
 * suma un realpath si es carpeta o enlace. Memoria O(e·p), p = profundidad del árbol: cada nivel abierto
 * guarda su lista ordenada.
 */
export function* repositoryFiles(root: string, report: Report): Generator<string> {
  const context: WalkContext = { root, realRoot: realpathSync(root), report, branch: new Set() };
  for (const entry of sortedEntries(root)) {
    yield* rootEntry(context, entry);
  }
}

/**
 * Emite, en orden estable, los archivos de las carpetas de CI, contenedores e infraestructura de la raíz.
 *
 * @param root - Raíz absoluta del repositorio.
 * @param report - Destino de las violaciones de enlaces (roto o fuera del repositorio).
 * @yields Cada ruta absoluta de un archivo de `.github/`, `.devcontainer/`, `docker/` o `infra/`.
 * @returns Un generador perezoso de rutas absolutas.
 *
 * Complejidad: la de `repositoryFiles`, sobre esas carpetas.
 */
export function* requestTextFiles(root: string, report: Report): Generator<string> {
  const context: WalkContext = { root, realRoot: realpathSync(root), report, branch: new Set() };
  for (const entry of sortedEntries(root)) {
    const full = join(root, entry.name);
    if (REQUEST_TEXT_DIRS.has(entry.name) && entryTarget(context, entry, full) === 'dir') {
      yield* walkDir(context, full);
    }
  }
}
