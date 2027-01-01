// Carpeta de salida del empaquetado de los sidecars (001 T021): decide si una carpeta es salida nuestra y la reemplaza
// entera. Regla cerrada: solo se toca una carpeta que no existe, está vacía o tiene únicamente archivos regulares con un
// nombre de salida (`core.js`, `engine.js`, `<nombre>.worker.js`, `package.json` con el contenido exacto que escribimos).
// El conjunto nuevo se escribe primero en una carpeta hermana (`.<carpeta>.dbm-new`, mismo sistema de archivos) y recién
// después se cambia por la anterior con dos `rename`; la anterior pasa a `.<carpeta>.dbm-old` y se vacía por nombre.
// Nada de borrado recursivo ni de seguir enlaces simbólicos.
// Patrón: ninguno; son funciones sobre el sistema de archivos.
import {
  type Dirent,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmdirSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';

import type { BundleResult } from './entries.ts';
import { isOwnedOutputName, PACKAGE_JSON } from './names.ts';

export { isOwnedOutputName } from './names.ts';

/** Un archivo de salida ya empaquetado en memoria: nombre plano y bytes. */
export interface OutputFile {
  readonly name: string;
  readonly contents: Uint8Array | string;
}

/** `package.json` de la salida: marca los `.js` como ESM. Es el único contenido de ese nombre que se reconoce como propio. */
export const OUTPUT_PACKAGE_JSON = `${JSON.stringify({ type: 'module' })}\n`;

/** Carpetas hermanas de la salida: la del conjunto nuevo en preparación y la de la salida anterior desplazada. */
interface Siblings {
  readonly staging: string;
  readonly displaced: string;
}

/**
 * Arma el error de carpeta ajena.
 *
 * @param detail - Ruta o nombre culpable (nunca contenido de archivos).
 * @returns El resultado fallido con `SIDECAR_OUT_DIR_NOT_OWNED`.
 */
function notOwned(detail: string): BundleResult<never> {
  return { ok: false, error: { code: 'SIDECAR_OUT_DIR_NOT_OWNED', detail } };
}

/**
 * Extrae el código del sistema (`ENOENT`, `ENOSPC`…) de un error lanzado por `node:fs`.
 *
 * Porqué: el detalle de los errores lleva solo ese código, nunca el mensaje, que trae rutas del equipo.
 *
 * @param error - Lo que se atrapó.
 * @returns El código, o `unknown` si el error no trae uno.
 */
function errnoCode(error: unknown): string {
  return typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : 'unknown';
}

/**
 * Nombres de las carpetas hermanas de `outDir`, en su misma carpeta padre para que `rename` sea atómico.
 *
 * @param outDir - Carpeta de salida (se normaliza con `resolve`).
 * @returns Las dos rutas hermanas.
 */
function siblingsOf(outDir: string): Siblings {
  const dir = resolve(outDir);
  const parent = dirname(dir);
  const name = basename(dir);
  return { staging: join(parent, `.${name}.dbm-new`), displaced: join(parent, `.${name}.dbm-old`) };
}

/**
 * Dice si existe algo (de cualquier tipo, sin seguir enlaces) en `path`.
 *
 * @param path - Ruta a mirar.
 * @returns `true` si existe.
 * @throws El error de `lstat` que no sea `ENOENT` (permisos, E/S), para que quien llama lo informe con su código.
 */
function exists(path: string): boolean {
  try {
    lstatSync(path);
    return true;
  } catch (error) {
    if (errnoCode(error) === 'ENOENT') return false;
    throw error;
  }
}

/**
 * Dice si una entrada de una carpeta de salida es un archivo propio.
 *
 * @param dir - Carpeta que la contiene.
 * @param entry - Entrada leída con `readdirSync(..., { withFileTypes: true })`.
 * @param checkPackage - Si exige que `package.json` tenga el contenido exacto de `OUTPUT_PACKAGE_JSON`.
 * @returns `true` si es un archivo regular con nombre de salida (y, si se pide, con el `package.json` exacto).
 */
function isOwnedEntry(dir: string, entry: Dirent, checkPackage: boolean): boolean {
  if (!entry.isFile() || !isOwnedOutputName(entry.name)) return false;
  if (!checkPackage || entry.name !== PACKAGE_JSON) return true;
  return readFileSync(join(dir, PACKAGE_JSON), 'utf8') === OUTPUT_PACKAGE_JSON;
}

/**
 * Lista los archivos propios de `dir`, sin modificar nada.
 *
 * Errores: `SIDECAR_OUT_DIR_NOT_OWNED` si `dir` es un enlace simbólico, no es una carpeta, o tiene algo que no es un
 * archivo regular con nombre de salida (o, con `checkPackage`, un `package.json` con otro contenido). Lanza el error de
 * `node:fs` si falla `readdirSync` o la lectura de un `package.json`, porque ese caso no tiene un código propio.
 *
 * Complejidad: O(d) tiempo y memoria; d = entradas de `dir` (no entra en subcarpetas).
 *
 * @param dir - Carpeta a mirar.
 * @param checkPackage - Si exige que `package.json` tenga el contenido exacto; en la carpeta en preparación puede haber
 *   quedado cortado por una falla, y es igual de nuestra.
 * @returns Los nombres propios, `undefined` si `dir` no existe, o el error.
 */
function ownedEntries(dir: string, checkPackage: boolean): BundleResult<readonly string[] | undefined> {
  let stat;
  try {
    stat = lstatSync(dir);
  } catch (error) {
    return errnoCode(error) === 'ENOENT' ? { ok: true, value: undefined } : notOwned(`${dir} (${errnoCode(error)})`);
  }
  if (stat.isSymbolicLink() || !stat.isDirectory()) return notOwned(dir);
  const owned: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!isOwnedEntry(dir, entry, checkPackage)) return notOwned(entry.name);
    owned.push(entry.name);
  }
  return { ok: true, value: owned };
}

/**
 * Borra de `dir` los archivos `names`, de a uno, y después la carpeta, que tiene que haber quedado vacía.
 *
 * Errores: lanza el error de `node:fs` (por ejemplo `ENOTEMPTY` si apareció un archivo que no estaba en `names`, que así
 * no se borra nunca).
 *
 * Complejidad: O(k) tiempo; k = nombres.
 *
 * @param dir - Carpeta que se vacía.
 * @param names - Nombres propios que tiene, según `ownedEntries` o `claimOutDir`.
 */
function removeOwnedDir(dir: string, names: readonly string[]): void {
  for (const name of names) unlinkSync(join(dir, name));
  rmdirSync(dir);
}

/**
 * Comprueba que `outDir` sea salida nuestra, sin modificar nada.
 *
 * Errores: `SIDECAR_OUT_DIR_NOT_OWNED` si es un enlace simbólico, no es una carpeta, o tiene algo que no es un archivo
 * regular con nombre de salida (o un `package.json` con otro contenido); el detalle es la ruta o el nombre culpable.
 * Lanza el error de `node:fs` en los mismos casos que `ownedEntries`.
 *
 * Efectos: lee `outDir`. Complejidad: O(d) tiempo y memoria; d = entradas de `outDir` (no entra en subcarpetas).
 *
 * @param outDir - Carpeta de salida, absoluta.
 * @returns Los nombres propios que ya había (vacío si la carpeta no existe), o el error.
 */
export function claimOutDir(outDir: string): BundleResult<readonly string[]> {
  const owned = ownedEntries(resolve(outDir), true);
  return owned.ok ? { ok: true, value: owned.value ?? [] } : owned;
}

/**
 * Termina o deshace un reemplazo que una corrida anterior dejó cortado, antes de mirar la salida.
 *
 * Contrato: quita la carpeta en preparación (nunca llegó a ser la salida); si la salida no está y sí la desplazada, la
 * corrida se cortó entre los dos `rename` y la desplazada vuelve a su lugar; si están las dos, el cambio ya se hizo y la
 * desplazada se vacía. Sin nada que recuperar, no toca nada. Es idempotente.
 *
 * Errores: `SIDECAR_OUT_DIR_NOT_OWNED` si una carpeta hermana tiene algo ajeno (no se borra); `SIDECAR_WRITE_FAILED` con el
 * código del sistema si falla un borrado o un `rename`. Lanza el error de `node:fs` si no puede leer una carpeta hermana
 * (ver `ownedEntries`).
 *
 * Efectos: borra archivos propios y carpetas hermanas vacías, y puede mover la desplazada a `outDir`. Complejidad: O(d)
 * tiempo y memoria; d = archivos de las carpetas hermanas.
 *
 * @param outDir - Carpeta de salida, absoluta.
 * @returns Éxito, o el error.
 */
export function recoverOutDir(outDir: string): BundleResult<void> {
  // Normalizada: un tramo `x/..` con `x` inexistente hace fallar a `lstat` y `rename` en el kernel.
  const target = resolve(outDir);
  const { staging, displaced } = siblingsOf(target);
  const staged = ownedEntries(staging, false);
  if (!staged.ok) return staged;
  const old = ownedEntries(displaced, true);
  if (!old.ok) return old;
  try {
    if (staged.value !== undefined) removeOwnedDir(staging, staged.value);
    if (old.value !== undefined) {
      if (exists(target)) removeOwnedDir(displaced, old.value);
      else renameSync(displaced, target);
    }
  } catch (error) {
    return { ok: false, error: { code: 'SIDECAR_WRITE_FAILED', detail: errnoCode(error) } };
  }
  return { ok: true, value: undefined };
}

/**
 * Escribe el conjunto nuevo entero en la carpeta en preparación, que tiene que no existir.
 *
 * Errores: lanza el error de `node:fs` (`EEXIST` si quedó una en preparación sin recuperar, `ENOSPC`…). Lo que haya
 * escrito queda en la carpeta en preparación, nunca en la salida.
 *
 * Complejidad: O(s) tiempo; s = bytes de la salida.
 *
 * @param staging - Carpeta en preparación.
 * @param files - Archivos nuevos.
 */
function writeStaging(staging: string, files: readonly OutputFile[]): void {
  mkdirSync(dirname(staging), { recursive: true });
  mkdirSync(staging);
  for (const file of files) writeFileSync(join(staging, file.name), file.contents);
}

/**
 * Reemplaza la salida por el conjunto nuevo: lo escribe entero aparte y recién entonces lo pone en lugar de la anterior.
 *
 * Contrato: llamarla después de `recoverOutDir` y con el resultado de `claimOutDir` sobre la misma carpeta. Si falla la
 * escritura (disco lleno), la salida anterior queda intacta y la carpeta en preparación se quita; si la corrida se corta
 * entre los dos `rename`, `recoverOutDir` de la próxima devuelve la anterior a su lugar. Solo borra, de a uno, los nombres
 * propios de `previous` que quedaron en la desplazada; si aparece otro, la desplazada queda y el error lo dice.
 *
 * Errores: `SIDECAR_WRITE_FAILED` con el código del sistema si falla crear, escribir, mover o borrar.
 *
 * Efectos: crea la carpeta padre si no existe, escribe la carpeta en preparación, la mueve a `outDir` y borra la
 * anterior. Complejidad: O(s + d) tiempo; s = bytes de la salida, d = archivos anteriores; memoria O(o) extra, o =
 * archivos nuevos.
 *
 * @param outDir - Carpeta de salida, absoluta.
 * @param files - Archivos nuevos, con nombres distintos.
 * @param previous - Nombres propios que había, según `claimOutDir`.
 * @returns Los nombres escritos, o el error.
 */
export function replaceOutDir(
  outDir: string,
  files: readonly OutputFile[],
  previous: readonly string[],
): BundleResult<readonly string[]> {
  const target = resolve(outDir);
  const { staging, displaced } = siblingsOf(target);
  try {
    writeStaging(staging, files);
  } catch (error) {
    // La salida no se tocó; la carpeta en preparación se quita ahora o, si tampoco se puede, en la próxima corrida.
    recoverOutDir(target);
    return { ok: false, error: { code: 'SIDECAR_WRITE_FAILED', detail: errnoCode(error) } };
  }
  try {
    const hadPrevious = exists(target);
    if (hadPrevious) renameSync(target, displaced);
    renameSync(staging, target);
    if (hadPrevious) removeOwnedDir(displaced, previous);
  } catch (error) {
    return { ok: false, error: { code: 'SIDECAR_WRITE_FAILED', detail: errnoCode(error) } };
  }
  return { ok: true, value: files.map((file) => file.name) };
}
