// Qué archivos tuvo Stryker en su entrada, según el propio reporte: Stryker 10.2 no lista los archivos sin mutantes,
// así que un archivo con código que no genera ninguno (por ejemplo «export const X = Y;») falta del reporte aunque la
// corrida esté sana. Se lo da por revisado solo si el reporte es de este árbol (`projectRoot`), si sus globs `mutate`
// (guardados en `config`) lo incluyen y si el archivo no cambió después de escribirse el reporte. Si falta cualquiera
// de esos datos, el alcance queda vacío y todo archivo ausente con código cuenta como faltante.
import { matchesGlob, resolve } from 'node:path';

/**
 * Alcance de una corrida de Stryker: lo que el reporte dice de sí mismo.
 *
 * Por qué: Stryker 10.2 no lista los archivos que no generaron mutantes. Sin la configuración guardada en el reporte,
 * no habría forma de saber si un archivo con código formó parte de la corrida.
 */
export interface ReportScope {
  /** Globs `mutate` de la corrida, en orden (un «!» al principio excluye). Vacío = no se excusa ningún archivo. */
  readonly mutate: readonly string[];
  /** Momento en que se escribió el reporte, en milisegundos (mtime del archivo). */
  readonly writtenAtMs: number;
}

/** Alcance vacío: no excusa ningún archivo. */
const NO_SCOPE: ReportScope = { mutate: [], writtenAtMs: 0 };

/**
 * Indica si un valor ya parseado es un objeto JSON: no `null` y no un arreglo.
 *
 * @param value - Valor sin tipo, como lo deja `JSON.parse`.
 * @returns `true` si es un objeto. Sirve de guarda de tipo para leer sus claves.
 */
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Lee el alcance de la corrida desde el reporte de Stryker.
 *
 * @param json - Contenido del reporte, tal como lo escribió Stryker.
 * @param root - Raíz desde la que corre el control. Un reporte de otro árbol no excusa nada.
 * @param writtenAtMs - Momento en que se escribió el reporte (mtime del archivo).
 * @returns El alcance con los globs `mutate`. Devuelve un alcance vacío si falta `projectRoot` o `config`, si `mutate`
 * no es un arreglo, si algún glob no es texto o si el reporte es de otro árbol.
 *
 * Errores: lanza si `json` no es JSON válido. Con un reporte así el control no sigue.
 *
 * Por qué: con un alcance vacío, todo archivo sin mutantes cuenta como faltante. Es el lado seguro: ante la duda, la
 * corrida no se aprueba.
 * Complejidad: O(r); n = r, tamaño del reporte (un parseo del JSON).
 */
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

/**
 * Indica si Stryker tuvo el archivo en su entrada.
 *
 * @param scope - Alcance de la corrida (ver `scopeOf`).
 * @param file - Ruta del archivo, relativa a la raíz y con «/», y su fecha de modificación en milisegundos.
 * @returns `true` si el archivo no cambió después del reporte y el último glob de `mutate` que lo nombra no es una
 * exclusión. `false` en cualquier otro caso.
 *
 * Por qué: como en Stryker, gana el último glob que casa: un «!» posterior vuelve a sacar el archivo. Un archivo que
 * cambió después del reporte no se puede dar por revisado, porque Stryker pudo no ver su versión actual.
 * Complejidad: O(g); n = g, globs de `mutate`.
 */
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
