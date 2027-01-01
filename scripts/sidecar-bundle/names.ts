// Regla de nombres de la salida del empaquetado de los sidecars (001 T021), en un solo lugar: la usan el armado de
// entradas (`entries.ts`), que rechaza un hilo cuyo nombre la salida no reconocería, y la carpeta de salida
// (`out-dir.ts`), que solo toca archivos con estos nombres.
// Patrón: ninguno; es una función pura.

/** Nombre del `package.json` que la salida escribe para marcar los `.js` como ESM. */
export const PACKAGE_JSON = 'package.json';

// Nombres de salida: los dos procesos y cada hilo en minúsculas, dígitos y guiones. Cerrada a propósito.
const OWNED_NAME = /^(?:core|engine|[a-z0-9][a-z0-9-]*\.worker)\.js$/;

/**
 * Dice si un nombre de archivo es de los que genera el empaquetado.
 *
 * Porqué: la carpeta de salida solo toca los archivos que esta regla reconoce, así que un hilo con otro nombre no
 * podría volver a reconocerse como propio en la corrida siguiente. `<nombre>` de un hilo va en minúsculas, dígitos y
 * guiones, y empieza con letra o dígito.
 *
 * @param name - Nombre plano, sin carpetas.
 * @returns `true` si es `package.json`, `core.js`, `engine.js` o `<nombre>.worker.js` con ese `<nombre>`.
 */
export function isOwnedOutputName(name: string): boolean {
  return name === PACKAGE_JSON || OWNED_NAME.test(name);
}
