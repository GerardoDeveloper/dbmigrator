// Qué archivos tuvo Stryker en su entrada, según el propio reporte: Stryker 10.2 no lista los archivos sin mutantes,
// así que un archivo con código que no genera ninguno (por ejemplo «export const X = Y;») falta del reporte aunque la
// corrida esté sana. Se lo da por revisado solo si el reporte es de este árbol (`projectRoot`), si sus globs `mutate`
// (guardados en `config`) lo incluyen y si el archivo no cambió después de escribirse el reporte. Si falta cualquiera
// de esos datos, el alcance queda vacío y todo archivo ausente con código cuenta como faltante.
import { matchesGlob, resolve } from 'node:path';

/** Alcance de una corrida de Stryker: lo que el reporte dice de sí mismo. */
export interface ReportScope {
  /** Globs `mutate` de la corrida, en orden (un «!» al principio excluye). Vacío = no se excusa ningún archivo. */
  readonly mutate: readonly string[];
  /** Momento en que se escribió el reporte, en milisegundos (mtime del archivo). */
  readonly writtenAtMs: number;
}

const NO_SCOPE: ReportScope = { mutate: [], writtenAtMs: 0 };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

// Lee el alcance del reporte. `root` es la raíz desde la que corre el control; un reporte de otro árbol no excusa nada.
// Complejidad: O(r), r = tamaño del reporte (un parseo del JSON).
export function scopeOf(json: string, root: string, writtenAtMs: number): ReportScope {
  const parsed: unknown = JSON.parse(json);
  if (!isRecord(parsed) || typeof parsed['projectRoot'] !== 'string' || !isRecord(parsed['config'])) {
    return NO_SCOPE;
  }
  const mutate = parsed['config']['mutate'];
  const globs = Array.isArray(mutate) ? mutate.filter((glob: unknown): glob is string => typeof glob === 'string') : [];
  const sameTree = resolve(parsed['projectRoot']) === resolve(root);
  // Un glob que no es texto deja el alcance sin saber: no se excusa nada.
  return sameTree && Array.isArray(mutate) && globs.length === mutate.length
    ? { mutate: globs, writtenAtMs }
    : NO_SCOPE;
}

// Indica si Stryker tuvo el archivo en su entrada: lo incluye el último glob de `mutate` que lo nombra (como en Stryker,
// un «!» posterior lo vuelve a sacar) y no cambió después del reporte. Complejidad: O(g), g = globs de `mutate`.
export function inScope(scope: ReportScope, file: { readonly path: string; readonly modifiedAtMs: number }): boolean {
  if (file.modifiedAtMs > scope.writtenAtMs) {
    return false;
  }
  let included = false;
  for (const glob of scope.mutate) {
    const negated = glob.startsWith('!');
    if (matchesGlob(file.path, negated ? glob.slice(1) : glob)) {
      included = !negated;
    }
  }
  return included;
}
