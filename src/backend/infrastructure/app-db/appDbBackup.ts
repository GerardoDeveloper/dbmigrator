// Copia `.bak-<versión>` de la App DB antes de migrar (001 T042, §26.1 paso 4, historia 6 escenario 2). La copia se
// toma con `VACUUM INTO`, que lee una instantánea consistente a través de la conexión (incluye lo que todavía está en
// el `-wal`), en un archivo temporal que se baja a disco y recién después se renombra al nombre final: un corte de luz
// deja la copia anterior o la nueva completa, nunca una a medias.
import { randomUUID } from 'node:crypto';
import { renameSync, rmSync } from 'node:fs';
import { dirname } from 'node:path';

import type { Database } from 'better-sqlite3';

import { err, ok, type Result } from '@shared/result';

import { withStorageCode, type AppDbOpenError } from './AppDbOpenError';
import { createOwnerOnlyFile, syncToDisk } from './appDbFile';

/**
 * Nombre de la copia de una base en `version` (§26.1: `*.bak-<versión>`).
 *
 * @param path - Ruta de la App DB.
 * @param version - Versión de esquema que tiene la base al copiarla.
 * @returns `<path>.bak-<version>`.
 */
export function backupPath(path: string, version: number): string {
  return `${path}.bak-${String(version)}`;
}

/** Copia tomada en un archivo temporal, lista para publicarse o descartarse. */
export interface Snapshot {
  readonly temp: string;
  readonly target: string;
}

/**
 * Toma la instantánea en un archivo temporal propio (nombre único, solo del dueño), bajado a disco.
 *
 * Complejidad: O(p) en tiempo y O(1) en memoria; p = páginas de la base (SQLite copia página por página).
 *
 * @param db - Conexión de escritura sin transacción abierta (`VACUUM` no corre dentro de una).
 * @param target - Nombre final de la copia.
 * @returns La instantánea, o `backup_failed` con el código (disco lleno, permisos); el temporal no queda.
 */
export function takeSnapshot(db: Database, target: string): Result<Snapshot, AppDbOpenError> {
  // Un nombre único por intento: dos aperturas a la vez no escriben ni borran el temporal de la otra.
  const temp = `${target}.tmp-${randomUUID()}`;
  try {
    // VACUUM INTO exige que el destino no exista o esté vacío; se crea antes para fijar sus permisos.
    createOwnerOnlyFile(temp);
    db.prepare('VACUUM INTO ?').run(temp);
    syncToDisk(temp);
    return ok({ temp, target });
  } catch (error) {
    discard({ temp, target });
    return err({ code: 'backup_failed', ...withStorageCode(error) });
  }
}

/**
 * Publica la instantánea con su nombre final. Reemplaza una copia previa de la misma versión (la de un intento que
 * falló y se deshizo, igual en contenido) en un solo `rename`.
 *
 * @param snapshot - Lo que devolvió `takeSnapshot`.
 * @returns La ruta final, o `backup_failed`; el temporal no queda.
 */
export function publishSnapshot(snapshot: Snapshot): Result<string, AppDbOpenError> {
  try {
    renameSync(snapshot.temp, snapshot.target);
    syncToDisk(dirname(snapshot.target), true);
    return ok(snapshot.target);
  } catch (error) {
    discard(snapshot);
    return err({ code: 'backup_failed', ...withStorageCode(error) });
  }
}

/**
 * Borra el temporal de una instantánea que no se publica.
 *
 * @param snapshot - Instantánea a descartar; no toca `target`.
 */
export function discard(snapshot: Snapshot): void {
  try {
    rmSync(snapshot.temp, { force: true });
  } catch {
    // Limpieza de mejor esfuerzo: el error que importa es el que ya se devuelve. Un temporal que queda no tiene el
    // nombre de una copia y no se confunde con ella.
  }
}
