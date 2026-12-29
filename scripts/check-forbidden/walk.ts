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

interface WalkContext {
  readonly root: string;
  readonly realRoot: string;
  readonly report: Report;
  // Carpetas reales de la rama que se está recorriendo: un enlace a una de ellas cerraría un ciclo.
  readonly branch: Set<string>;
}

type Target = 'file' | 'dir' | undefined;

const insideRoot = (context: WalkContext, real: string): boolean =>
  real === context.realRoot || real.startsWith(context.realRoot + sep);

function sortedEntries(dir: string): Dirent[] {
  try {
    return readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  } catch {
    // Una raíz que no existe (por ejemplo, tests/ todavía sin crear) no aporta archivos.
    return [];
  }
}

// Tipo de lo que apunta el enlace; informa la violación si está roto o sale del repositorio.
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

function entryTarget(context: WalkContext, entry: Dirent, full: string): Target {
  if (entry.isSymbolicLink()) {
    return linkTarget(context, full);
  }
  if (entry.isDirectory()) {
    return 'dir';
  }
  return entry.isFile() ? 'file' : undefined;
}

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

// Archivos revisables, en orden estable. Complejidad: O(f), f = entradas de las carpetas recorridas (cada una con un
// realpath si es carpeta o enlace); memoria O(p), p = profundidad del árbol.
export function* repositoryFiles(root: string, report: Report): Generator<string> {
  const context: WalkContext = { root, realRoot: realpathSync(root), report, branch: new Set() };
  for (const entry of sortedEntries(root)) {
    yield* rootEntry(context, entry);
  }
}
