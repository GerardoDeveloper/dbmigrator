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
 * Pedido de una página por clave (*keyset*): los `limit` borradores siguientes al cursor `after`, en orden de creación.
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
  /** Crea o reemplaza el borrador con la hora del reloj inyectado. */
  save(draft: DraftInput<TData>): Result<void, StorageError>;
  /** Lee un borrador; `undefined` si no existe. */
  get(id: DraftId): Result<DraftEntry<TData> | undefined, StorageError>;
  /** Lee una página. `limit` entre 1 y el tope del adaptador; fuera de rango o un cursor ajeno es `invalid_data`. */
  list(request: DraftPageRequest): Result<DraftPage<TData>, StorageError>;
  /** Borra el borrador; `true` si existía. */
  delete(id: DraftId): Result<boolean, StorageError>;
}
