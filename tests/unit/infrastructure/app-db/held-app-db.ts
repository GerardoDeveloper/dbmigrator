// App DB tomada en exclusiva para las pruebas del barrido de temporales (001 T043): la abre y migra como el arranque y
// la toma con `holdAppDb`, que es lo único que entrega una `HeldAppDb`. No entra en el producto.
import { join } from 'node:path';

import type { Database } from 'better-sqlite3';

import { holdAppDb, type HeldAppDb } from '@infrastructure/app-db/heldAppDb';
import { FOUNDATION_MIGRATIONS } from '@infrastructure/app-db/migrations/foundation';
import { openAppDb } from '@infrastructure/app-db/openAppDb';

const connections: Database[] = [];

/** Abre, migra y toma `dbmigrator.db` en `dir`; `closeHeldAppDbs` la cierra. */
export function holdIn(dir: string): HeldAppDb {
  const opened = openAppDb({ path: join(dir, 'dbmigrator.db'), migrations: FOUNDATION_MIGRATIONS, busyTimeoutMs: 0 });
  if (!opened.ok) throw new Error(opened.error.code);
  connections.push(opened.value.connection);
  const held = holdAppDb(opened.value.connection);
  if (!held.ok) throw new Error(held.error.code);
  return held.value;
}

/** Cierra las App DB de `holdIn`; va en `afterEach`, antes de borrar las carpetas. */
export function closeHeldAppDbs(): void {
  for (const db of connections.splice(0)) if (db.open) db.close();
}

/** Cierra ya la App DB de la última `holdIn`: la base deja de estar tomada. */
export function closeLastHeldAppDb(): void {
  connections.pop()?.close();
}
