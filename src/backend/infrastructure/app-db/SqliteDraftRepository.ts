// Repository de los borradores de plan sobre la tabla `drafts` de la App DB (001 T042, §14). `data` es JSON que se
// valida con el esquema que inyecta la feature dueña del borrador, al leer y al escribir; un registro que no pasa se
// devuelve marcado como dañado, nunca se descarta (FR-017). Patrón: Repository (Art. XVIII 1.9.0), con lecturas por
// páginas por clave (*keyset* sobre el `rowid`, sin OFFSET) para no cargar la tabla entera. Se pagina por `rowid` y
// no por `id` porque un `id` dañado (NULL o BLOB, que SQLite admite en una clave primaria de texto) rompería el cursor.
import type { Database, Statement } from 'better-sqlite3';
import { z } from 'zod';

import type { Clock } from '@application/ports/Clock';
import type {
  DraftEntry,
  DraftInput,
  DraftPage,
  DraftPageRequest,
  DraftRepository,
} from '@application/ports/DraftRepository';
import type { StorageError } from '@application/ports/StorageError';
import { parseIdentifier, type DraftId } from '@domain/value-objects/Identifier';
import { err, ok, type Result } from '@shared/result';

import { parseJson, STORED_TIMESTAMP, storageFailure, storedNow } from './storedRows';

/** Tope de borradores por página: acota la memoria de una lectura. */
export const MAX_DRAFT_PAGE = 100;

const DRAFT_ROW = z.object({
  id: z.string(),
  name: z.string().nullable(),
  data: z.string(),
  updated_at: STORED_TIMESTAMP,
});
const PAGE_LIMIT = z.int().min(1).max(MAX_DRAFT_PAGE);
// El cursor es el `rowid` en decimal, sin ceros a la izquierda y dentro de los enteros seguros de JavaScript.
const CURSOR = z.string().regex(/^(?:0|[1-9]\d{0,14})$/u);
const PAGE_ROW = z.object({ cursor: z.int().nonnegative() });
const COLUMNS = 'SELECT rowid AS cursor, id, name, data, updated_at FROM drafts';

/**
 * Borradores sobre better-sqlite3. Requiere la tabla `drafts` (migración 1 de FOUNDATION_MIGRATIONS).
 *
 * @typeParam TData - Contenido del borrador, tal como lo define su esquema.
 */
export class SqliteDraftRepository<TData> implements DraftRepository<TData> {
  readonly #clock: Clock;
  readonly #schema: z.ZodType<TData>;
  readonly #statements: {
    readonly select: Statement<[string]>;
    readonly page: Statement<[number, number]>;
    readonly upsert: Statement<[string, string | null, string, string]>;
    readonly remove: Statement<[string]>;
  };

  /**
   * @param db - Conexión abierta por openAppDb, ya migrada.
   * @param deps - Reloj para `updated_at` y esquema Zod de `data` (el de la feature dueña del borrador).
   * @throws El error de SQLite si la tabla no existe (la base no se migró: error de programación).
   */
  constructor(db: Database, deps: { readonly clock: Clock; readonly schema: z.ZodType<TData> }) {
    this.#clock = deps.clock;
    this.#schema = deps.schema;
    this.#statements = {
      select: db.prepare(`${COLUMNS} WHERE id = ?`),
      page: db.prepare(`${COLUMNS} WHERE rowid > ? ORDER BY rowid LIMIT ?`),
      upsert: db.prepare(
        'INSERT INTO drafts (id, name, data, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET ' +
          'name = excluded.name, data = excluded.data, updated_at = excluded.updated_at',
      ),
      remove: db.prepare('DELETE FROM drafts WHERE id = ?'),
    };
  }

  /**
   * Valida `data` con el esquema y guarda el borrador.
   *
   * Complejidad: O(b + log n); b = tamaño de `data` serializado, n = borradores guardados.
   *
   * @param draft - Borrador a guardar.
   * @returns `ok`, `invalid_data` si el id, el nombre o `data` no son válidos o no se pueden serializar a JSON, o
   * `storage_failed`.
   */
  save(draft: DraftInput<TData>): Result<void, StorageError> {
    const text = this.#serialize(draft);
    if (text === undefined) return err({ code: 'invalid_data' });
    try {
      this.#statements.upsert.run(draft.id, draft.name, text, storedNow(this.#clock));
      return ok(undefined);
    } catch (error) {
      return storageFailure(error);
    }
  }

  /**
   * Lee un borrador.
   *
   * Complejidad: O(b + log n); b = tamaño de su `data`, n = borradores guardados.
   *
   * @param id - Borrador a leer.
   * @returns La entrada (válida o dañada), `undefined` si no existe, o `storage_failed`.
   */
  get(id: DraftId): Result<DraftEntry<TData> | undefined, StorageError> {
    try {
      const row: unknown = this.#statements.select.get(id);
      return ok(row === undefined ? undefined : this.#toEntry(row, id));
    } catch (error) {
      return storageFailure(error);
    }
  }

  /**
   * Lee una página en orden de creación, incluidos los dañados.
   *
   * Complejidad: O(k·b + log n) en tiempo y O(k·b) en memoria; k = `limit` (como mucho {@link MAX_DRAFT_PAGE}),
   * b = tamaño de un `data`, n = borradores guardados. La memoria no depende de n.
   *
   * @param request - Cursor (`next` de la página anterior) y tamaño.
   * @returns La página, `invalid_data` si `limit` está fuera de 1..MAX_DRAFT_PAGE o el cursor no es uno emitido por
   * este Repository, o `storage_failed`.
   */
  list(request: DraftPageRequest): Result<DraftPage<TData>, StorageError> {
    const after = request.after === undefined ? 0 : CURSOR.safeParse(request.after);
    if (!PAGE_LIMIT.safeParse(request.limit).success || (after !== 0 && !after.success)) {
      return err({ code: 'invalid_data' });
    }
    const entries: DraftEntry<TData>[] = [];
    let last = 0;
    try {
      for (const row of this.#statements.page.iterate(
        after === 0 ? 0 : Number.parseInt(after.data, 10),
        request.limit,
      )) {
        const cursor = PAGE_ROW.safeParse(row);
        last = cursor.success ? cursor.data.cursor : last;
        // Acotado por `limit`: la página nunca pasa de MAX_DRAFT_PAGE entradas.
        entries.push(this.#toEntry(row, rawId(row)));
      }
    } catch (error) {
      return storageFailure(error);
    }
    return ok({ entries, next: entries.length === request.limit ? String(last) : null });
  }

  /**
   * Borra un borrador.
   *
   * Complejidad: O(log n); n = borradores guardados.
   *
   * @param id - Borrador a borrar.
   * @returns `true` si existía, o `storage_failed`.
   */
  delete(id: DraftId): Result<boolean, StorageError> {
    try {
      return ok(this.#statements.remove.run(id).changes > 0);
    } catch (error) {
      return storageFailure(error);
    }
  }

  /**
   * Valida y serializa un borrador a guardar.
   *
   * @param draft - Borrador recibido.
   * @returns El JSON de `data`, o `undefined` si algo no es válido.
   */
  #serialize(draft: DraftInput<TData>): string | undefined {
    if (!parseIdentifier('DraftId', draft.id).ok || (draft.name !== null && typeof draft.name !== 'string')) {
      return undefined;
    }
    const parsed = this.#schema.safeParse(draft.data);
    if (!parsed.success) return undefined;
    try {
      // JSON.stringify lanza con un bigint o un ciclo, y devuelve undefined con una función: nada de eso se guarda.
      const text: unknown = JSON.stringify(parsed.data);
      return typeof text === 'string' ? text : undefined;
    } catch {
      return undefined;
    }
  }

  /**
   * Valida una fila leída y la convierte en entrada.
   *
   * @param row - Fila cruda de better-sqlite3.
   * @param key - Texto del `id` para la marca de dañado.
   * @returns La entrada válida, o la marca con el motivo.
   */
  #toEntry(row: unknown, key: string): DraftEntry<TData> {
    const parsed = DRAFT_ROW.safeParse(row);
    const id = parsed.success ? parseIdentifier('DraftId', parsed.data.id) : undefined;
    if (!parsed.success || id?.ok !== true) return { status: 'damaged', key, reason: 'invalid_row' };
    const json = parseJson(parsed.data.data);
    if (!json.ok) return { status: 'damaged', key, reason: 'invalid_json' };
    const data = this.#schema.safeParse(json.value);
    if (!data.success) return { status: 'damaged', key, reason: 'invalid_data' };
    const { name, updated_at: updatedAt } = parsed.data;
    return { status: 'valid', id: id.value, name, data: data.data, updatedAt };
  }
}

/**
 * Texto del `id` de una fila, aunque la fila esté dañada (para el cursor y para la marca).
 *
 * @param row - Fila cruda.
 * @returns El `id` si es texto; si no (NULL o BLOB dañado), un texto vacío.
 */
function rawId(row: unknown): string {
  if (typeof row !== 'object' || row === null || !('id' in row)) return '';
  return typeof row.id === 'string' ? row.id : '';
}
