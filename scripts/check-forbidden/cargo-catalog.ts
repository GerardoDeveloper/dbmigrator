// Catálogo de dependencias de un workspace de Cargo: un crate de crates/ que declara `db = { workspace = true }` hereda
// el paquete que nombra `[workspace.dependencies]` del Cargo.toml del shell. Ese catálogo se revisa como un manifiesto de
// lib (015 T033(e)); el resto del Cargo.toml del shell no. La regla robusta, sobre el grafo que resuelve cargo, es la de
// scripts/dev/check-rust.py; esta es la capa de texto, por línea, que también corre sin cargo.
const SHELL_PREFIX = 'src/backend/shell/';
const MANIFEST_NAME = 'Cargo.toml';
const CATALOG = 'workspace.dependencies';

export function isShellManifest(relativePath: string): boolean {
  return relativePath.startsWith(SHELL_PREFIX) && relativePath.split('/').pop() === MANIFEST_NAME;
}

// Nombre de la tabla de una línea de encabezado de TOML («[a.b]», «[[a.b]]», «[ "a" . b ]» → «a.b»), o undefined.
function headerName(line: string): string | undefined {
  const trimmed = line.trim();
  if (!trimmed.startsWith('[')) {
    return undefined;
  }
  const close = trimmed.indexOf(']');
  return trimmed.slice(0, close === -1 ? trimmed.length : close).replace(/[[\]"'\s]/gu, '');
}

const inCatalog = (name: string): boolean => name === CATALOG || name.startsWith(`${CATALOG}.`);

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
