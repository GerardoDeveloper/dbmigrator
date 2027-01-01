// Carpetas temporales reales de las pruebas de la App DB (001 T042). Va aparte de app-db-fixtures.ts para que las
// pruebas del proyecto `unit` no carguen better-sqlite3. No entra en el producto.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dirs: string[] = [];

/** Crea una carpeta temporal que `removeTempDirs` borra después. */
export function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'dbm-appdb-'));
  dirs.push(dir);
  return dir;
}

/** Borra las carpetas de `tempDir`; va en `afterEach`. */
export function removeTempDirs(): void {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
}

/** Ruta de una App DB dentro de una carpeta temporal nueva. */
export function tempDbPath(): string {
  return join(tempDir(), 'dbmigrator.db');
}
