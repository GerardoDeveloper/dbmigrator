// Soporte de las pruebas de la App DB (001 T042): carpetas temporales reales, migraciones de prueba y huella de un
// archivo para comprobar que una base no se tocó. No entra en el producto.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';

import Sqlite, { type Database } from 'better-sqlite3';

import type { AppDbMigration } from '@infrastructure/app-db/AppDbMigration';
import { FOUNDATION_MIGRATIONS } from '@infrastructure/app-db/migrations/foundation';

export { removeTempDirs, tempDbPath, tempDir } from './temp-dirs.ts';

/** Migración de prueba que crea una tabla `t<version>`. */
export function tableMigration(version: number): AppDbMigration {
  return {
    version,
    name: `table-${String(version)}`,
    up: (db) => {
      db.exec(`CREATE TABLE t${String(version)} (x)`);
    },
  };
}

/** Las migraciones de la fundación más `extra` de prueba a continuación (versiones 2, 3…). */
export function foundationPlus(...extra: readonly ((version: number) => AppDbMigration)[]): AppDbMigration[] {
  return [...FOUNDATION_MIGRATIONS, ...extra.map((make, index) => make(FOUNDATION_MIGRATIONS.length + index + 1))];
}

/** Migración `version` que lanza al correr, después de crear una tabla (para ver que se deshace). */
export function failingMigration(version: number): AppDbMigration {
  return {
    version,
    name: 'fails',
    up: (db) => {
      db.exec('CREATE TABLE half_done (x)');
      throw new Error('boom');
    },
  };
}

/** SHA-256 del contenido de un archivo. */
export function digest(path: string): string {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

/** Nombres de los archivos de una carpeta, ordenados. */
export function listDir(dir: string): string[] {
  return readdirSync(dir).sort();
}

/** Abre una conexión cruda (sin el mecanismo) para preparar o inspeccionar una base. */
export function raw(path: string, readonly = false): Database {
  return new Sqlite(path, { readonly });
}

// Páginas libres que deja `limitPages`: alcanzan para crear una tabla y subir la versión, no para un BLOB grande.
const SPARE_PAGES = 4;

/**
 * Limita la conexión a las páginas que ya tiene la base más unas pocas (`max_page_count`), para simular un disco lleno
 * real sin llenar el disco de la máquina. Se fija en la conexión cruda antes de `applyMigration`, porque una migración
 * no puede correr ningún PRAGMA.
 */
export function limitPages(db: Database): void {
  const pages: unknown = db.pragma('page_count', { simple: true });
  if (typeof pages !== 'number') throw new Error('page_count is not a number');
  db.pragma(`max_page_count = ${String(pages + SPARE_PAGES)}`);
}

/** Lee la versión de `schema_version` con una conexión cruda de solo lectura. */
export function rawVersion(path: string): unknown {
  const db = raw(path, true);
  try {
    return db.prepare('SELECT version FROM schema_version').pluck().get();
  } finally {
    db.close();
  }
}

/** Nombres de las tablas de una base, ordenados, con una conexión cruda de solo lectura. */
export function tableNames(path: string): string[] {
  const db = raw(path, true);
  try {
    const names = db.prepare("SELECT name FROM sqlite_schema WHERE type = 'table' ORDER BY name").pluck().all();
    return names.filter((name): name is string => typeof name === 'string');
  } finally {
    db.close();
  }
}
