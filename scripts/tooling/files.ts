import { readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

/**
 * Carpetas que nunca se recorren: dependencias, salidas de build, reportes locales y el repositorio de Git.
 *
 * Por qué: revisar `node_modules` o `dist` tardaría mucho y daría hallazgos de código ajeno.
 */
export const SKIPPED_DIRS: ReadonlySet<string> = new Set([
  'node_modules',
  'dist',
  'coverage',
  'reports',
  'target',
  '.git',
]);

/**
 * Convierte una ruta absoluta en una ruta relativa a la raíz, con «/» como separador.
 *
 * @param root - Raíz del repositorio.
 * @param absolutePath - Ruta absoluta dentro de la raíz.
 * @returns La ruta relativa con «/», aunque el sistema use «\\».
 */
export function toPosixPath(root: string, absolutePath: string): string {
  return relative(root, absolutePath).split(sep).join('/');
}

/**
 * Recorre un directorio en profundidad y emite todos sus archivos, sin entrar en `SKIPPED_DIRS`.
 *
 * @param dir - Directorio a recorrer.
 * @yields Cada ruta de archivo bajo `dir`, en orden alfabético por entrada.
 * @returns Un generador con las rutas de los archivos, en orden alfabético por entrada.
 *
 * Efectos: lee el sistema de archivos. Si `dir` no existe, no emite nada y no falla.
 * Memoria O(p), p = profundidad del árbol, porque el recorrido es perezoso.
 */
export function* walkFiles(dir: string): Generator<string> {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    // Una raíz que no existe (por ejemplo, tests/ todavía sin crear) no aporta archivos.
    return;
  }
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const full = join(dir, entry.name);
    if (entry.isDirectory() && !SKIPPED_DIRS.has(entry.name)) {
      yield* walkFiles(full);
    } else if (entry.isFile()) {
      yield full;
    }
  }
}

/**
 * Devuelve la extensión de un archivo, con el punto.
 *
 * @param filePath - Ruta o nombre de archivo.
 * @returns La extensión («.ts»), o cadena vacía si no tiene.
 *
 * Por qué: un punto antes de la última barra (una carpeta «v1.2») no cuenta como extensión.
 */
export function extensionOf(filePath: string): string {
  const dot = filePath.lastIndexOf('.');
  const slash = Math.max(filePath.lastIndexOf('/'), filePath.lastIndexOf('\\'));
  return dot > slash ? filePath.slice(dot) : '';
}
