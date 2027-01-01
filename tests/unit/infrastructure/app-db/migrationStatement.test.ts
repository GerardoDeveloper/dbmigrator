// Lista cerrada de sentencias de migración (001 T042, §26.1 paso 4): lo que se acepta y lo que se rechaza antes de
// compilar, con comentarios, mayúsculas, prefijo de esquema, comillas, EXPLAIN y funciones de tabla `pragma_*`.
import { describe, expect, it } from 'vitest';

import { isAllowedMigrationStatement } from '@infrastructure/app-db/migrationStatement';

describe('isAllowedMigrationStatement', () => {
  it.each([
    'CREATE TABLE t (x)',
    '  create index t_x on t (x) -- by x',
    '/* lead */ INSERT INTO t VALUES (1);',
    'ALTER TABLE t ADD COLUMN y',
    'DROP TABLE t',
    "UPDATE t SET x = 'PRAGMA locking_mode = EXCLUSIVE'",
    'DELETE FROM t',
    'REPLACE INTO t VALUES (1)',
    'WITH c AS (SELECT 1) SELECT * FROM c',
    'VALUES (1)',
    'REINDEX',
    'REINDEX NOCASE',
    'PRAGMA foreign_key_check',
    'pragma Foreign_Key_Check(t);',
    'PRAGMA main.table_info("t")',
    'PRAGMA "main"."index_list"(t)',
    'PRAGMA integrity_check(1)',
    'PRAGMA page_count',
    'PRAGMA max_page_count',
    'PRAGMA max_page_count = 12',
    "SELECT * FROM pragma_table_info('t')",
    'SELECT name FROM "PRAGMA_FOREIGN_KEY_LIST"(\'t\')',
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
    'EXPLAIN PRAGMA query_only = 1',
    'EXPLAIN QUERY PLAN SELECT 1',
    'PRAGMA locking_mode = EXCLUSIVE',
    'PRAGMA locking_mode',
    'PRAGMA locking_mode(EXCLUSIVE)',
    'PRAGMA busy_timeout = 0',
    'PRAGMA foreign_keys = OFF',
    'PRAGMA schema_version = 1',
    'PRAGMA main.journal_mode = DELETE',
    'PRAGMA "writable_schema" = ON',
    'PRAGMA [query_only] = 1',
    'PRAGMA `recursive_triggers` = 1',
    'PRAGMA foreign_key_check = 1',
    'PRAGMA table_info(t) x',
    'PRAGMA max_page_count(5)',
    'PRAGMA max_page_count = -1',
    'PRAGMA max_page_count = 0x10',
    'PRAGMA temp.max_page_count = 5',
    'PRAGMA',
    'PRAGMA main.',
    'SELECT * FROM pragma_optimize',
    'SELECT * FROM "pragma_locking_mode"',
    "SELECT * FROM 'pragma_optimize'",
    'SELECT * FROM [PRAGMA_OPTIMIZE]',
    '"CREATE" TABLE t (x)',
    "SELECT 'unterminated",
    'SELECT "unterminated',
    'SELECT 1\0; COMMIT',
    '',
    '-- only a comment',
  ])('refuses %s', (sql) => {
    expect(isAllowedMigrationStatement(sql)).toBe(false);
  });

  it('reads doubled quotes as escaped quotes, not as the end of the name', () => {
    expect(isAllowedMigrationStatement('PRAGMA "table_info"(" "" ")')).toBe(true);
    expect(isAllowedMigrationStatement('PRAGMA "table""_info"')).toBe(false);
  });

  it('does not fold non-ASCII letters, which SQLite does not fold either', () => {
    // U+212A (signo Kelvin) se pasa a «k» con toLowerCase; SQLite no lo iguala con «k».
    expect(isAllowedMigrationStatement('PRAGMA foreign_\u212Aey_check')).toBe(false);
  });
});
