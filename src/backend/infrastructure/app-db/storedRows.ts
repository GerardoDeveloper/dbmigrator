// Piezas comunes de los Repository de la App DB (001 T042, §14): hora de guardado, traducción de errores y lectura de
// JSON sin lanzar. Los valores que salen de la base se validan con Zod en cada Repository.
import { z } from 'zod';

import type { Clock } from '@application/ports/Clock';
import type { StorageError } from '@application/ports/StorageError';
import { err, ok, type Result } from '@shared/result';

import { storageCodeOf } from './AppDbOpenError';

/** `updated_at` tal como se guarda: ISO 8601 en UTC con `Z`, el formato de `Date.prototype.toISOString`. */
export const STORED_TIMESTAMP = z.iso.datetime();

/**
 * Hora de guardado para `updated_at`.
 *
 * @param clock - Reloj inyectado.
 * @returns La hora en ISO 8601 UTC. Es un dato propio de la app, no un dato migrado: por eso puede pasar por `Date`.
 */
export function storedNow(clock: Clock): string {
  return new Date(clock.now()).toISOString();
}

/**
 * Traduce lo que lanzó better-sqlite3 a un `StorageError`, sin el mensaje (L-019).
 *
 * @param error - Lo capturado.
 * @returns `storage_failed`, con `storageCode` si tiene la forma de un código.
 */
export function storageFailure(error: unknown): Result<never, StorageError> {
  const storageCode = storageCodeOf(error);
  return err(storageCode === undefined ? { code: 'storage_failed' } : { code: 'storage_failed', storageCode });
}

/**
 * Lee un texto JSON sin lanzar.
 *
 * Complejidad: O(b) en tiempo y memoria; b = largo del texto (un solo registro).
 *
 * @param text - Texto de la columna.
 * @returns El valor, o `undefined` si el texto no es JSON.
 */
export function parseJson(text: string): Result<unknown, undefined> {
  try {
    return ok(JSON.parse(text));
  } catch {
    // JSON.parse solo lanza SyntaxError: el registro se informa como dañado, no se descarta.
    return err(undefined);
  }
}
