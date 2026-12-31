// Revisión de un archivo: la ruta (nombres de motores en carpetas o en el nombre), las reglas por línea de cualquier
// lenguaje y, para TS y JS, las reglas que necesitan distinguir comentario, string y código (script-scan.ts).
import { readFileSync } from 'node:fs';

import { extensionOf, toPosixPath } from '../tooling/files.ts';
import { catalogLines, isShellManifest } from './cargo-catalog.ts';
import { engineInPath, ignoredEngines, inLibFolder } from './engine-names.ts';
import { scanLines } from './line-rules.ts';
import { fileReporter } from './rules.ts';
import { SCRIPT_EXTENSIONS, scanScript } from './script-scan.ts';
import type { Report } from './types.ts';

// Código de cualquier lenguaje del repositorio (los marcadores de pendiente valen para todos).
const CODE_EXTENSIONS: ReadonlySet<string> = new Set([
  ...SCRIPT_EXTENSIONS,
  '.html',
  '.css',
  '.scss',
  '.go',
  '.java',
  '.kt',
  '.kts',
  '.rs',
  '.proto',
  '.sh',
  '.bash',
  '.py',
]);
// Manifiestos de las carpetas lib (el Cargo.toml de un crate de crates/): una dependencia que nombra un motor tampoco va
// en un módulo genérico (015 T033(e)). Fuera de esas carpetas los .toml no se revisan: son configuración, no código.
const LIB_MANIFEST_EXTENSION = '.toml';

/**
 * Archivo a revisar, con la raíz del repositorio para calcular su ruta relativa.
 */
export interface ScannedFile {
  /** Raíz absoluta del repositorio. */
  readonly root: string;
  /** Ruta absoluta del archivo, dentro de `root`. */
  readonly absolutePath: string;
}

/**
 * Indica si un archivo se revisa por contenido: código de cualquier lenguaje del repositorio, o un manifiesto `.toml`
 * dentro de una carpeta lib. Los demás `.toml` son configuración y no se revisan.
 *
 * @param extension - Extensión del archivo, con el punto (por ejemplo `.ts`).
 * @param path - Ruta del archivo con `/` como separador, relativa a la raíz del repositorio.
 * @returns `true` si `scanFile` tiene que leer y revisar las líneas del archivo.
 *
 * Complejidad: O(l); l = largo de la ruta (la búsqueda en el conjunto de extensiones es O(1)).
 */
const isScannedCode = (extension: string, path: string): boolean =>
  CODE_EXTENSIONS.has(extension) || (extension === LIB_MANIFEST_EXTENSION && inLibFolder(path));

/**
 * Revisa un archivo: su ruta, sus líneas y, si es TS o JS, su árbol sintáctico.
 *
 * @param target - Archivo a revisar.
 * @param report - Destino de las violaciones.
 *
 * Efectos: lee el archivo completo del disco. Los archivos de extensión no revisada solo pasan por la regla de ruta.
 * Complejidad: O(c), c = caracteres del archivo (una pasada por línea y, en TS y JS, un recorrido del árbol).
 */
export function scanFile(target: ScannedFile, report: Report): void {
  const path = toPosixPath(target.root, target.absolutePath);
  const hit = fileReporter(path, report);
  const engines = ignoredEngines(path);
  const inPath = engines === undefined ? undefined : engineInPath(path, engines);
  if (inPath !== undefined) {
    hit('engine-name-outside-plugins', 1, inPath);
  }
  const extension = extensionOf(target.absolutePath);
  if (engines !== undefined && !inLibFolder(path) && isShellManifest(path)) {
    scanLines(catalogLines(readFileSync(target.absolutePath, 'utf8')), { engines, hit });
    return;
  }
  if (!isScannedCode(extension, path)) {
    return;
  }
  const text = readFileSync(target.absolutePath, 'utf8');
  const script = SCRIPT_EXTENSIONS.has(extension);
  scanLines(text, { engines: script ? undefined : engines, hit });
  if (script) {
    scanScript({ path, extension, text, engines }, hit);
  }
}
