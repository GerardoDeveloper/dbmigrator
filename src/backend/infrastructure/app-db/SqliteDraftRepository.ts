// Repository de los borradores de plan sobre la tabla `drafts` de la App DB (001 T042, §14). `data` es JSON que se
// valida con el esquema que inyecta la feature dueña del borrador, al leer y al escribir; un registro que no pasa se
// devuelve marcado como dañado, nunca se descarta (FR-017). Patrón: Repository (Art. XVIII 1.9.0), con lecturas por
// páginas por clave (*keyset* sobre el `rowid`, sin OFFSET) para no cargar la tabla entera. Se pagina por `rowid` y
// no por `id` porque un `id` dañado (NULL o BLOB, que SQLite admite en una clave primaria de texto) rompería el cursor.
// El `rowid` se lee como bigint: cubre todo el rango de SQLite (−2^63 a 2^63−1) y el cursor siempre avanza.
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

import { encodeStoredJson } from './storedJson';
import { isStorableText, parseJson, STORED_TIMESTAMP, storageFailure, storedNow } from './storedRows';

/** Tope de borradores por página: acota la memoria de una lectura. */
export const MAX_DRAFT_PAGE = 100;

const DRAFT_ROW = z.object({
  id: z.string(),
  name: z.string().nullable(),
  data: z.string(),
  updated_at: STORED_TIMESTAMP,
});
const PAGE_LIMIT = z.int().min(1).max(MAX_DRAFT_PAGE);
// El cursor es `rowid + 2^63` en decimal sin ceros a la izquierda: un entero de 0 a 2^64−1, opaco para quien llama.
const CURSOR_OFFSET = 2n ** 63n;
const MAX_CURSOR = 2n ** 64n - 1n;
const CURSOR = z.string().regex(/^(?:0|[1-9]\d{0,19})$/u);
const PAGE_ROW = z.object({ cursor: z.bigint() });
const COLUMNS = 'SELECT id, name, data, updated_at FROM drafts';
const PAGE_COLUMNS = 'SELECT rowid AS cursor, id, name, data, updated_at FROM drafts';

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
    readonly first: Statement<[number]>;
    readonly page: Statement<[bigint, number]>;
    readonly upsert: Statement<[string, string | null, string, string]>;
    readonly remove: Statement<[string]>;
  };

  /**
   * Prepara las sentencias una sola vez. El esquema de `data` lo pone la feature dueña del borrador, no este Repository.
   *
   * @param db - Conexión abierta por openAppDb, ya migrada.
   * @param deps - Reloj para `updated_at` y esquema Zod de `data` (el de la feature dueña del borrador).
   * @throws {Error} El error de SQLite si la tabla no existe (la base no se migró: error de programación).
   */
  constructor(db: Database, deps: { readonly clock: Clock; readonly schema: z.ZodType<TData> }) {
    this.#clock = deps.clock;
    this.#schema = deps.schema;
    this.#statements = {
      select: db.prepare(`${COLUMNS} WHERE id = ?`),
      first: db.prepare<[number]>(`${PAGE_COLUMNS} ORDER BY rowid LIMIT ?`).safeIntegers(true),
      page: db.prepare<[bigint, number]>(`${PAGE_COLUMNS} WHERE rowid > ? ORDER BY rowid LIMIT ?`).safeIntegers(true),
      upsert: db.prepare(
        'INSERT INTO drafts (id, name, data, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET ' +
          'name = excluded.name, data = excluded.data, updated_at = excluded.updated_at',
      ),
      remove: db.prepare('DELETE FROM drafts WHERE id = ?'),
    };
  }

  /**
   * Valida `data` con el esquema de la feature dueña y guarda el borrador con la hora del reloj inyectado.
   *
   * Invariante: lo que no se leería igual no se guarda. Se rechaza con `invalid_data` si el `id` no es un UUID v7
   * canónico, si el nombre o `data` tienen sustitutos UTF-16 sueltos (SQLite los cambiaría por U+FFFD), o si `data` no
   * sobrevive a la ida y vuelta por JSON (`-0`, `undefined`, fechas, prototipos ajenos). Por qué: un borrador guardado
   * distinto del que se escribió es un dato corrupto que nadie ve.
   *
   * Complejidad: O(b + log n) tiempo y O(b) memoria; b = tamaño de `data` serializado, n = borradores guardados.
   *
   * @param draft - Borrador a guardar.
   * @returns `ok`; `invalid_data` si algo de lo anterior no se cumple (no se escribió nada); o `storage_failed`, también
   * si el reloj da una hora que no se puede guardar.
   */
  save(draft: DraftInput<TData>): Result<void, StorageError> {
    const text = this.#serialize(draft);
    if (text === undefined) return err({ code: 'invalid_data' });
    const stamp = storedNow(this.#clock);
    if (stamp === undefined) return err({ code: 'storage_failed' });
    try {
      this.#statements.upsert.run(draft.id, draft.name, text, stamp);
      return ok(undefined);
    } catch (error) {
      return storageFailure(error);
    }
  }

  /**
   * Lee un borrador. Una fila dañada no se descarta: vuelve como `damaged` con su motivo, para que quien la lee pueda
   * informarla.
   *
   * Complejidad: O(b + log n) tiempo y O(b) memoria; b = tamaño de su `data`, n = borradores guardados.
   *
   * @param id - Borrador a leer.
   * @returns La entrada válida o dañada; `undefined` si no existe o si el `id` tiene sustitutos sueltos (nunca se
   * guardó así); o `storage_failed`.
   */
  get(id: DraftId): Result<DraftEntry<TData> | undefined, StorageError> {
    // Un id con sustitutos sueltos llegaría cambiado a SQLite y podría encontrar otra fila; ninguno se guardó así.
    if (!isStorableText(id)) return ok(undefined);
    try {
      const row: unknown = this.#statements.select.get(id);
      return ok(row === undefined ? undefined : this.#toEntry(row, id));
    } catch (error) {
      return storageFailure(error);
    }
  }

  /**
   * Lee una página en orden de `rowid`, incluidos los dañados.
   *
   * Contrato del puerto: un recorrido no repite ni pierde los borradores que existían al empezar y no se borraron.
   * Un borrador creado durante el recorrido puede no aparecer: sin `AUTOINCREMENT` (§14), SQLite le puede dar el
   * `rowid` de la última fila borrada, que ya quedó detrás del cursor. Un `save` de uno que existe conserva su `rowid`.
   *
   * Complejidad: O(k·b + log n) en tiempo y O(k·b) en memoria; k = `limit` (como mucho `MAX_DRAFT_PAGE`),
   * b = tamaño de un `data`, n = borradores guardados. La memoria no depende de n.
   *
   * @param request - Cursor (`next` de la página anterior) y tamaño.
   * @returns La página, `invalid_data` si `limit` está fuera de 1..MAX_DRAFT_PAGE o el cursor no es uno emitido por
   * este Repository, o `storage_failed`.
   */
  list(request: DraftPageRequest): Result<DraftPage<TData>, StorageError> {
    const after = request.after === undefined ? null : decodeCursor(request.after);
    if (!PAGE_LIMIT.safeParse(request.limit).success || after === undefined) return err({ code: 'invalid_data' });
    const { limit } = request;
    const entries: DraftEntry<TData>[] = [];
    let last: bigint | undefined;
    try {
      const rows = after === null ? this.#statements.first.iterate(limit) : this.#statements.page.iterate(after, limit);
      for (const row of rows) {
        const cursor = PAGE_ROW.safeParse(row);
        // Con `safeIntegers` el rowid siempre llega como bigint; si no, no hay cursor que avance: se informa.
        if (!cursor.success) return err({ code: 'storage_failed' });
        last = cursor.data.cursor;
        // Acotado por `limit`: la página nunca pasa de MAX_DRAFT_PAGE entradas.
        entries.push(this.#toEntry(row, rawId(row)));
      }
    } catch (error) {
      return storageFailure(error);
    }
    return ok({ entries, next: entries.length === limit && last !== undefined ? String(last + CURSOR_OFFSET) : null });
  }

  /**
   * Borra un borrador. Borrar uno que no existe no es un error.
   *
   * Complejidad: O(log n) tiempo y O(1) memoria; n = borradores guardados.
   *
   * @param id - Borrador a borrar.
   * @returns `true` si existía, `false` si no (o si el `id` tiene sustitutos sueltos); o `storage_failed`.
   */
  delete(id: DraftId): Result<boolean, StorageError> {
    if (!isStorableText(id)) return ok(false);
    try {
      return ok(this.#statements.remove.run(id).changes > 0);
    } catch (error) {
      return storageFailure(error);
    }
  }

  /**
   * Valida el `id` y el `name` del borrador, y serializa `data` de forma que se lea igual.
   *
   * @param draft - Borrador recibido.
   * @returns El JSON de `data`, o `undefined` si el `id`, el `name` o `data` no son válidos.
   */
  #serialize(draft: DraftInput<TData>): string | undefined {
    if (!parseIdentifier('DraftId', draft.id).ok || (draft.name !== null && !isStorableText(draft.name))) {
      return undefined;
    }
    return encodeStoredJson(this.#schema, draft.data);
  }

  /**
   * Valida una fila leída y la convierte en entrada.
   *
   * @param row - Fila cruda de better-sqlite3.
   * @param key - Texto del `id` para la marca de dañado.
   * @returns La entrada válida, o la marca con el motivo (`invalid_data` también si el esquema lanzó).
   */
  #toEntry(row: unknown, key: string): DraftEntry<TData> {
    const parsed = DRAFT_ROW.safeParse(row);
    const id = parsed.success ? parseIdentifier('DraftId', parsed.data.id) : undefined;
    if (!parsed.success || id?.ok !== true) return { status: 'damaged', key, reason: 'invalid_row' };
    const json = parseJson(parsed.data.data);
    if (!json.ok) return { status: 'damaged', key, reason: 'invalid_json' };
    const data = this.#validate(json.value);
    if (data === undefined) return { status: 'damaged', key, reason: 'invalid_data' };
    const { name, updated_at: updatedAt } = parsed.data;
    return { status: 'valid', id: id.value, name, data: data.value, updatedAt };
  }

  /**
   * Valida `data` leído con el esquema de la feature dueña, sin dejar que una excepción del esquema salga de la fila.
   *
   * Invariante: lo que lance el esquema (la pila agotada por un anidamiento profundo, un `refine` que lanza) es un
   * dato que no pasa, no una falla del almacén. Por qué: FR-017 pide devolver la fila marcada como dañada, y una
   * excepción convertida en `storage_failed` tiraría la página entera y no dejaría pasar de esa fila.
   *
   * @param value - JSON ya leído.
   * @returns El dato validado envuelto, o `undefined` si no pasa el esquema o el esquema lanzó.
   */
  #validate(value: unknown): { readonly value: TData } | undefined {
    try {
      const data = this.#schema.safeParse(value);
      return data.success ? { value: data.data } : undefined;
    } catch {
      // Ver el invariante: una excepción del esquema es un dato dañado de esta fila.
      return undefined;
    }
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

/**
 * Lee un cursor emitido por `SqliteDraftRepository.list`.
 *
 * @param text - Cursor recibido.
 * @returns El `rowid` después del cual sigue la página, o `undefined` si el texto no es un cursor válido.
 */
function decodeCursor(text: string): bigint | undefined {
  if (!CURSOR.safeParse(text).success) return undefined;
  const value = BigInt(text);
  return value <= MAX_CURSOR ? value - CURSOR_OFFSET : undefined;
}
