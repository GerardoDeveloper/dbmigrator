// Carpeta de salida del empaquetado de los sidecars (001 T021): decide si una carpeta es salida nuestra y la reemplaza
// archivo por archivo. Regla cerrada: solo se toca una carpeta que no existe, está vacía o tiene únicamente archivos
// regulares con un nombre de salida (`core.js`, `engine.js`, `<nombre>.worker.js`, `package.json` con el contenido exacto
// que escribimos). Nada de borrado recursivo ni de seguir enlaces simbólicos.
// Patrón: ninguno; son dos funciones sobre el sistema de archivos.
import { lstatSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import type { BundleResult } from './entries.ts';

/** Un archivo de salida ya empaquetado en memoria: nombre plano y bytes. */
export interface OutputFile {
  readonly name: string;
  readonly contents: Uint8Array | string;
}

/** `package.json` de la salida: marca los `.js` como ESM. Es el único contenido de ese nombre que se reconoce como propio. */
export const OUTPUT_PACKAGE_JSON = `${JSON.stringify({ type: 'module' })}\n`;

const PACKAGE_JSON = 'package.json';
// Nombres de salida: los dos procesos y cada hilo en minúsculas, dígitos y guiones. Cerrada a propósito.
const OWNED_NAME = /^(?:core|engine|[a-z0-9][a-z0-9-]*\.worker)\.js$/;

/**
 * Dice si un nombre de archivo es de los que genera el empaquetado.
 *
 * @param name - Nombre plano, sin carpetas.
 * @returns `true` si es `package.json`, `core.js`, `engine.js` o `<nombre>.worker.js`.
 */
export function isOwnedOutputName(name: string): boolean {
  return name === PACKAGE_JSON || OWNED_NAME.test(name);
}

function notOwned(detail: string): BundleResult<never> {
  return { ok: false, error: { code: 'SIDECAR_OUT_DIR_NOT_OWNED', detail } };
}

function errnoCode(error: unknown): string {
  return typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : 'unknown';
}

/**
 * Comprueba que `outDir` sea salida nuestra, sin modificar nada.
 *
 * Errores: `SIDECAR_OUT_DIR_NOT_OWNED` si es un enlace simbólico, no es una carpeta, o tiene algo que no es un archivo
 * regular con nombre de salida (o un `package.json` con otro contenido); el detalle es la ruta o el nombre culpable.
 *
 * Efectos: lee `outDir`. Complejidad: O(d) tiempo y memoria; d = entradas de `outDir` (no entra en subcarpetas).
 *
 * @param outDir - Carpeta de salida, absoluta.
 * @returns Los nombres propios que ya había (vacío si la carpeta no existe), o el error.
 */
export function claimOutDir(outDir: string): BundleResult<readonly string[]> {
  let stat;
  try {
    stat = lstatSync(outDir);
  } catch (error) {
    return errnoCode(error) === 'ENOENT' ? { ok: true, value: [] } : notOwned(`${outDir} (${errnoCode(error)})`);
  }
  if (stat.isSymbolicLink() || !stat.isDirectory()) return notOwned(outDir);
  const owned: string[] = [];
  for (const entry of readdirSync(outDir, { withFileTypes: true })) {
    if (!entry.isFile() || !isOwnedOutputName(entry.name)) return notOwned(entry.name);
    if (entry.name === PACKAGE_JSON && readFileSync(join(outDir, PACKAGE_JSON), 'utf8') !== OUTPUT_PACKAGE_JSON) {
      return notOwned(entry.name);
    }
    owned.push(entry.name);
  }
  return { ok: true, value: owned };
}

/**
 * Escribe la salida nueva y después quita los archivos propios anteriores que ya no se generan (un hilo que se borró).
 *
 * Contrato: llamarla solo con el resultado de `claimOutDir` sobre la misma carpeta. Escribe primero y borra después, así
 * una falla a mitad de camino nunca deja la carpeta sin `core.js`; solo borra nombres propios, de a uno.
 *
 * Errores: `SIDECAR_WRITE_FAILED` con el código del sistema si falla crear, escribir o borrar.
 *
 * Efectos: crea `outDir` si no existe, escribe y borra archivos. Complejidad: O(s + d) tiempo; s = bytes de la salida,
 * d = archivos anteriores; memoria O(o) extra, o = archivos nuevos (el `Set` de nombres).
 *
 * @param outDir - Carpeta de salida, absoluta.
 * @param files - Archivos nuevos.
 * @param previous - Nombres propios que había, según `claimOutDir`.
 * @returns Los nombres escritos, o el error.
 */
export function replaceOutDir(
  outDir: string,
  files: readonly OutputFile[],
  previous: readonly string[],
): BundleResult<readonly string[]> {
  const written = new Set<string>();
  try {
    mkdirSync(outDir, { recursive: true });
    for (const file of files) {
      writeFileSync(join(outDir, file.name), file.contents);
      written.add(file.name);
    }
    for (const name of previous) if (!written.has(name)) unlinkSync(join(outDir, name));
  } catch (error) {
    return { ok: false, error: { code: 'SIDECAR_WRITE_FAILED', detail: errnoCode(error) } };
  }
  return { ok: true, value: [...written] };
}
