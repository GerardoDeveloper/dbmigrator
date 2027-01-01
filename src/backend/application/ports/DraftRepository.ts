// Puerto Repository de los borradores de plan (001 T042, §14 `drafts`, Art. XVIII 1.9.0). Lo implementa
// el adaptador de infrastructure/app-db. El contenido (`data`) lo define la feature dueña del borrador: el
// adaptador lo recibe como esquema inyectado y lo valida al leer y al escribir.
import type { DraftId } from '@domain/value-objects/Identifier';
import type { Result } from '@shared/result';

import type { DamagedRecord, StorageError } from './StorageError';

/** Borrador a guardar. `name` es opcional en la tabla (`NULL`). */
export interface DraftInput<TData> {
  readonly id: DraftId;
  readonly name: string | null;
  readonly data: TData;
}

/** Borrador válido leído. `updatedAt` es ISO 8601 en UTC. */
export interface DraftRecord<TData> extends DraftInput<TData> {
  readonly status: 'valid';
  readonly updatedAt: string;
}

/** Un borrador leído: válido o marcado como dañado (la clave es el texto crudo del `id`, vacío si no es texto). */
export type DraftEntry<TData> = DraftRecord<TData> | DamagedRecord<string>;

/**
 * Pedido de una página por clave (*keyset*): los `limit` borradores siguientes al cursor `after`, en un orden estable.
 * `after` es opaco: solo vale el `next` de una página anterior; sin `after`, la primera página.
 */
export interface DraftPageRequest {
  readonly after?: string;
  readonly limit: number;
}

/** Una página de borradores. `next` es el cursor de la página siguiente, o `null` si no hay más. */
export interface DraftPage<TData> {
  readonly entries: readonly DraftEntry<TData>[];
  readonly next: string | null;
}

/**
 * Borradores de plan. Patrón: Repository (Art. XVIII), porque la App DB es un almacén propio persistente; las
 * lecturas van por páginas para no cargar la tabla entera (memoria O(1) respecto de la cantidad de borradores).
 */
export interface DraftRepository<TData> {
  /**
   * Crea o reemplaza el borrador con la hora del reloj inyectado. Lo que no se leería igual no se guarda.
   *
   * Invariante: `data` se valida con el esquema de la feature y se guarda solo si el esquema lo devuelve sin cambios.
   * Un esquema con `.default()` o `.transform()` que altere el valor (agregue un campo, cambie el tipo) se rechaza con
   * `invalid_data`: lo guardado no sería lo que se escribió ni se leería igual.
   *
   * @param draft - Borrador a guardar.
   * @returns `ok`; `invalid_data` si el borrador no se puede guardar para leerlo igual (también si el esquema altera
   * `data`); o `storage_failed`.
   */
  save(draft: DraftInput<TData>): Result<void, StorageError>;
  /**
   * Lee un borrador. Una fila dañada vuelve marcada, no se descarta.
   *
   * @param id - Borrador a leer.
   * @returns La entrada válida o dañada; `undefined` si no existe; o `storage_failed`.
   */
  get(id: DraftId): Result<DraftEntry<TData> | undefined, StorageError>;
  /**
   * Lee una página por cursor, en un orden estable, sin cargar la tabla entera.
   *
   * Contrato de un recorrido (desde la primera página hasta `next === null`): devuelve una sola vez cada borrador que
   * existía al empezar y no se borró durante el recorrido, sin repetir ninguno. Un borrador creado durante el recorrido
   * puede aparecer o no; uno borrado durante el recorrido puede haber aparecido antes de borrarse. No es una foto de la
   * tabla: cada página se lee en su propia consulta.
   *
   * @param request - Cursor (`after`, opaco) y tamaño (`limit`).
   * @returns La página y el cursor de la siguiente (`null` si no hay más); `invalid_data` si `limit` está fuera de
   * rango o el cursor no lo emitió este Repository; o `storage_failed`.
   */
  list(request: DraftPageRequest): Result<DraftPage<TData>, StorageError>;
  /**
   * Borra el borrador.
   *
   * @param id - Borrador a borrar.
   * @returns `true` si existía, `false` si no; o `storage_failed`.
   */
  delete(id: DraftId): Result<boolean, StorageError>;
}
