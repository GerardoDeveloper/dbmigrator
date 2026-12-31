// Catálogo de dependencias de un workspace de Cargo: un crate de crates/ que declara `db = { workspace = true }` hereda
// el paquete que nombra `[workspace.dependencies]` del Cargo.toml del shell. Ese catálogo se revisa como un manifiesto de
// lib (015 T033(e)); el resto del Cargo.toml del shell no. La regla robusta, sobre el grafo que resuelve cargo, es la de
// scripts/dev/check-rust.py; esta es la capa de texto, por línea, que también corre sin cargo.
const SHELL_PREFIX = 'src/backend/shell/';
const MANIFEST_NAME = 'Cargo.toml';
const CATALOG = 'workspace.dependencies';

/**
 * Indica si una ruta es el `Cargo.toml` del shell de Tauri (`src/backend/shell/`).
 *
 * El control de catálogo solo mira ese archivo: el resto de los manifiestos del repositorio no lo necesita.
 *
 * @param relativePath - Ruta relativa a la raíz del repositorio, con `/` como separador.
 * @returns `true` si la ruta empieza en `src/backend/shell/` y su último segmento es `Cargo.toml`.
 *
 * Complejidad: O(l); l = largo de la ruta.
 */
export function isShellManifest(relativePath: string): boolean {
  return relativePath.startsWith(SHELL_PREFIX) && relativePath.split('/').pop() === MANIFEST_NAME;
}

/**
 * Lee el nombre de la tabla de una línea de encabezado de TOML.
 *
 * Quita corchetes, comillas y espacios, así `[ "a" . b ]` y `[a.b]` dan el mismo nombre. Hace falta para saber a qué
 * tabla pertenecen las líneas que siguen. Es una lectura por línea: no entiende cadenas multilínea. La regla robusta
 * es la de `scripts/dev/check-rust.py`, que usa el parser de TOML.
 *
 * @param line - Una línea del archivo TOML.
 * @returns El nombre normalizado («a.b»), o `undefined` si la línea no es un encabezado de tabla.
 *
 * Complejidad: O(l); l = largo de la línea.
 */
function headerName(line: string): string | undefined {
  const trimmed = line.trim();
  if (!trimmed.startsWith('[')) {
    return undefined;
  }
  const close = trimmed.indexOf(']');
  return trimmed.slice(0, close === -1 ? trimmed.length : close).replace(/[[\]"'\s]/gu, '');
}

/**
 * Indica si una tabla es `[workspace.dependencies]` o una de sus subtablas.
 *
 * El punto en la comparación evita que `workspace.dependenciesX` cuente como catálogo.
 *
 * @param name - Nombre de la tabla, ya normalizado por `headerName`.
 * @returns `true` para `workspace.dependencies` y `workspace.dependencies.<algo>`; `false` para cualquier otra tabla.
 *
 * Complejidad: O(l); l = largo del nombre.
 */
const inCatalog = (name: string): boolean => name === CATALOG || name.startsWith(`${CATALOG}.`);

/**
 * Deja solo las líneas del catálogo `[workspace.dependencies]` de un `Cargo.toml` del shell.
 *
 * Las demás líneas se vacían en lugar de borrarse, para que el número de línea de un hallazgo siga siendo el del
 * archivo. Antes de la primera tabla todas quedan vacías.
 *
 * @param text - Contenido completo del `Cargo.toml`.
 * @returns El mismo texto, con una línea por cada una del original y solo el catálogo con contenido.
 *
 * Complejidad: O(c); c = caracteres de `text` (una pasada por línea).
 */
export function catalogLines(text: string): string {
  let inside = false;
  return text
    .split('\n')
    .map((line) => {
      const name = headerName(line);
      if (name !== undefined) {
        inside = inCatalog(name);
        return '';
      }
      return inside ? line : '';
    })
    .join('\n');
}
