// Lista cerrada de sentencias de migración (001 T042, §26.1 paso 4): lo que se acepta y lo que se rechaza antes de
// compilar, con comentarios y espacios iniciales, mayúsculas, comillas y EXPLAIN. Ningún PRAGMA: el mecanismo ya
// comprueba las claves foráneas antes del COMMIT.
import { describe, expect, it } from 'vitest';

import { isAllowedMigrationStatement } from '@infrastructure/app-db/migrationStatement';

describe('isAllowedMigrationStatement', () => {
  it.each([
    'CREATE TABLE t (x)',
    '  create index t_x on t (x) -- by x',
    '/* lead */ INSERT INTO t VALUES (1);',
    '-- first\n/* second */\n\tAlTeR TABLE t ADD COLUMN y',
    'DROP TABLE t',
    "UPDATE t SET x = 'PRAGMA locking_mode = EXCLUSIVE'",
    'DELETE FROM t',
    'REPLACE INTO t VALUES (1)',
    'WITH c AS (SELECT 1) SELECT * FROM c',
    "SELECT name FROM sqlite_schema WHERE type = 'table'",
    'REINDEX',
    'REINDEX NOCASE',
    // Los seis espacios ASCII del tokenizador de SQLite, con el tabulador vertical (ODD 001 T034).
    ' \t\n\v\f\rCREATE TABLE t (x)',
    "CREATE TRIGGER g AFTER INSERT ON t BEGIN SELECT RAISE(ROLLBACK, 'x'); END",
  ])('accepts %s', (sql) => {
    expect(isAllowedMigrationStatement(sql)).toBe(true);
  });

  it.each([
    'BEGIN',
    'COMMIT',
    '/* c */ commit -- x',
    'END TRANSACTION',
    '  rollback  ;  ',
    'SAVEPOINT s',
    'RELEASE s',
    "ATTACH ':memory:' AS o",
    'DETACH o',
    'VACUUM',
    'ANALYZE',
    'VALUES (1)',
    'EXPLAIN PRAGMA query_only = 1',
    'EXPLAIN QUERY PLAN SELECT 1',
    'PRAGMA foreign_key_check',
    'pragma Foreign_Key_Check(t);',
    'PRAGMA main.table_info("t")',
    'PRAGMA integrity_check(1)',
    'PRAGMA page_count',
    'PRAGMA max_page_count = 12',
    'PRAGMA locking_mode = EXCLUSIVE',
    'PRAGMA busy_timeout = 0',
    'PRAGMA foreign_keys = OFF',
    'PRAGMA schema_version = 1',
    'PRAGMA "writable_schema" = ON',
    '/* x */ -- y\n PRAGMA query_only = 1',
    'PRAGMA foreign_\u212Aey_check',
    '"CREATE" TABLE t (x)',
    '[SELECT] 1',
    'CREATEx TABLE t (x)',
    'SELECT 1\0; COMMIT',
    '/* unterminated comment SELECT 1',
    '',
    '   ',
    '-- only a comment',
  ])('refuses %s', (sql) => {
    expect(isAllowedMigrationStatement(sql)).toBe(false);
  });

  it('reads a comment that ends at the first */, so a verb hidden after it does not count', () => {
    expect(isAllowedMigrationStatement('/* a */ "q" /* b */ SELECT 1')).toBe(false);
  });
});
