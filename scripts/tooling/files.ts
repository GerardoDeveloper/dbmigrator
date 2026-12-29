import { readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

// Carpetas que nunca se recorren: dependencias, salidas de build y reportes locales.
const SKIPPED_DIRS: ReadonlySet<string> = new Set(['node_modules', 'dist', 'coverage', 'reports', 'target', '.git']);

export function toPosixPath(root: string, absolutePath: string): string {
  return relative(root, absolutePath).split(sep).join('/');
}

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

export function listRootFiles(root: string): string[] {
  return readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(root, entry.name))
    .sort((a, b) => a.localeCompare(b));
}

export function extensionOf(filePath: string): string {
  const dot = filePath.lastIndexOf('.');
  const slash = Math.max(filePath.lastIndexOf('/'), filePath.lastIndexOf('\\'));
  return dot > slash ? filePath.slice(dot) : '';
}
