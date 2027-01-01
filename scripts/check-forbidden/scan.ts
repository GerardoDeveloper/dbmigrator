// Revisión de un archivo: la ruta (nombres de motores en carpetas o en el nombre), las reglas por línea de cualquier
// lenguaje y, para TS y JS, las reglas que necesitan distinguir comentario, string y código (script-scan.ts).
import { readFileSync } from 'node:fs';

import { extensionOf, toPosixPath } from '../tooling/files.ts';
import { catalogLines, isShellManifest } from './cargo-catalog.ts';
import { engineInPath, ignoredEngines, inLibFolder } from './engine-names.ts';
import { scanGoldenCopy } from './golden-vectors.ts';
import { scanLines, scanPrivacyLines } from './line-rules.ts';
import { fileReporter, type Hit } from './rules.ts';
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
// Texto de configuración que puede armar una petición (CI, contenedores, infraestructura): solo pasa por la regla de
// privacidad (015 T026). Los `.md` nunca: son documentación, no peticiones.
const REQUEST_TEXT_EXTENSIONS: ReadonlySet<string> = new Set([
  ...CODE_EXTENSIONS,
  '.yml',
  '.yaml',
  '.json',
  '.toml',
  '.tf',
  '.hcl',
  '.ps1',
  '.lock',
  '.env',
  '.example',
  '.mk',
]);
// Un juego de vectores dorados es un `.json` (001 FR-028).
const JSON_EXTENSION = '.json';
const REQUEST_TEXT_NAMES = /(?:^|\/)(?:Dockerfile[^/]*|Containerfile|Makefile)$/u;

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
 * Indica si un archivo es texto que puede armar una petición y por eso pasa por la regla de privacidad por línea.
 *
 * @param path - Ruta con `/`, relativa a la raíz del repositorio.
 * @returns `true` para código, YAML, JSON, TOML, Terraform, PowerShell, `.env`, `.lock`, `.hcl`, `.mk`, `Dockerfile` y
 * `Makefile`; `false` para `.md`, que es documentación y no una petición.
 */
const isRequestText = (path: string): boolean =>
  REQUEST_TEXT_EXTENSIONS.has(extensionOf(path)) || REQUEST_TEXT_NAMES.test(path);

/**
 * Archivo que no es código, con lo que ya se sabe de él.
 */
interface ConfigText {
  /** Ruta con `/`, relativa a la raíz del repositorio. */
  readonly path: string;
  /** Extensión con el punto. */
  readonly extension: string;
  /** Informador del archivo. */
  readonly hit: Hit;
}

/**
 * Revisa un archivo que no es código: la privacidad si puede armar una petición y, si es `.json`, que no sea una copia
 * de vectores dorados.
 *
 * Complejidad: O(c); c = caracteres del archivo.
 *
 * @param absolutePath - Ruta absoluta para leerlo.
 * @param file - Ruta relativa, extensión e informador.
 */
function scanConfigText(absolutePath: string, file: ConfigText): void {
  if (!isRequestText(file.path)) return;
  const text = readFileSync(absolutePath, 'utf8');
  scanPrivacyLines(text, file.hit);
  if (file.extension === JSON_EXTENSION) scanGoldenCopy(file.path, text, file.hit);
}

/**
 * Revisa un archivo: su ruta, sus líneas y, si es TS o JS, su árbol sintáctico.
 *
 * Porqué: cada tipo de archivo tiene su propia lectura. El código de otros lenguajes se revisa por línea, y solo TS y
 * JS se parsean, porque ahí hace falta distinguir comentario, cadena y código. El manifiesto de Rust del shell pasa
 * por las reglas de motores de sus líneas de catálogo, sin la de privacidad.
 *
 * Efectos: lee el archivo completo del disco. Un archivo que no es código solo pasa por la regla de ruta y, si es texto
 * que puede armar una petición, por la de privacidad. Complejidad: O(c), c = caracteres del archivo (una pasada por
 * línea y, en TS y JS, un recorrido del árbol).
 *
 * @param target - Archivo a revisar, con la raíz del repositorio.
 * @param report - Destino de las violaciones.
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
    scanLines(catalogLines(readFileSync(target.absolutePath, 'utf8')), { engines, hit, privacy: false });
    return;
  }
  if (!isScannedCode(extension, path)) {
    scanConfigText(target.absolutePath, { path, extension, hit });
    return;
  }
  const text = readFileSync(target.absolutePath, 'utf8');
  const script = SCRIPT_EXTENSIONS.has(extension);
  scanLines(text, { engines: script ? undefined : engines, hit, privacy: !script });
  if (script) {
    scanScript({ path, extension, text, engines }, hit);
  }
}

/**
 * Revisa solo la regla de privacidad de un archivo de las carpetas de CI, contenedores e infraestructura, que no son
 * código del producto y no pasan por las demás reglas.
 *
 * Porqué: un email del usuario dentro de una petición sale del equipo aunque el archivo no sea código (015 FR-035).
 *
 * Efectos: lee el archivo solo si `isRequestText` lo acepta. Complejidad: O(c), c = caracteres del archivo.
 *
 * @param target - Archivo a revisar, con la raíz del repositorio.
 * @param report - Destino de las violaciones.
 */
export function scanRequestText(target: ScannedFile, report: Report): void {
  const path = toPosixPath(target.root, target.absolutePath);
  if (isRequestText(path)) {
    scanPrivacyLines(readFileSync(target.absolutePath, 'utf8'), fileReporter(path, report));
  }
}
