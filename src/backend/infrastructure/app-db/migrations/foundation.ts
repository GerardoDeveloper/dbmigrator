// Migraciones de la App DB que son de 001 T042 (§14, data-model.md): `settings` y `drafts`, con las restricciones
// exactas de la tabla de §14. `schema_version` la crea el mecanismo (openAppDb), no una migración.
import type { AppDbMigration } from '../AppDbMigration';

// Una sentencia por llamada: la capacidad de la migración no acepta varias en un texto.
const SETTINGS = 'CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL)';
const DRAFTS = 'CREATE TABLE drafts (id TEXT PRIMARY KEY, name TEXT, data TEXT NOT NULL, updated_at TEXT NOT NULL)';

/** Migraciones de la fundación, en orden. Las features siguientes agregan las suyas a continuación. */
export const FOUNDATION_MIGRATIONS: readonly AppDbMigration[] = [
  {
    version: 1,
    name: 'settings-and-drafts',
    up: (connection) => {
      connection.exec(SETTINGS);
      connection.exec(DRAFTS);
    },
  },
];
