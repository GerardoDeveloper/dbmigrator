// Lista cerrada de lo que una migración de la App DB puede ejecutar (001 T042, §26.1 paso 4: «cada una en
// transacción»). Se decide sobre el texto **antes** de compilarlo, porque SQLite aplica algunos PRAGMA al compilarlos y
// otros cambian la conexión sin que un ROLLBACK los deshaga. Es una lista de lo permitido (L-020): todo verbo que no
// figura se rechaza, también los que SQLite sume mañana.

/** Verbos con los que puede empezar una sentencia de migración: DDL, DML, consultas y `REINDEX`. Ningún PRAGMA. */
const ALLOWED_VERBS: ReadonlySet<string> = new Set([
  'create',
  'alter',
  'drop',
  'insert',
  'update',
  'delete',
  'replace',
  'select',
  'with',
  'reindex',
]);

// Espacios y comentarios iniciales según el tokenizador de SQLite (espacios solo ASCII; un `/*` sin cerrar llega al
// final). Sin nada después del grupo repetido, la expresión no retrocede: cada vuelta empieza con otro carácter. El
// tabulador vertical (U+000B) va como `\cK` y no `\v`: Stryker muta `\v` a `\V`, que con la bandera `u` no compila
// (ODD 001 T034), y `\x0b` lo rechaza `no-control-regex`.
const LEADING_NOISE = /^(?:[ \t\n\cK\f\r]+|--[^\n]*(?:\n|$)|\/\*[\s\S]*?(?:\*\/|$))*/u;
const FIRST_WORD = /^[A-Za-z]+/u;

/**
 * Dice si una sentencia de migración está en la lista cerrada: quita los espacios y comentarios iniciales y exige que
 * la primera palabra sea uno de `ALLOWED_VERBS`, sin distinguir mayúsculas. Rechaza así todo PRAGMA, el control de
 * transacción (`BEGIN`, `COMMIT`, `END`, `ROLLBACK`, `SAVEPOINT`, `RELEASE`), `ATTACH`, `DETACH`, `VACUUM`, `ANALYZE`
 * y `EXPLAIN`. Lo que pasa y no es SQL válido lo rechaza SQLite al compilar; varias sentencias en un texto las rechaza
 * better-sqlite3.
 *
 * Por qué sobre el texto: un PRAGMA rechazado después de `prepare` ya quedó aplicado en la conexión. Por qué sin
 * PRAGMA de consulta: el mecanismo ya corre `foreign_key_check` antes del `COMMIT`, y el esquema se lee en
 * `sqlite_schema`.
 *
 * Complejidad: O(s) en tiempo y memoria; s = largo del texto de la sentencia.
 *
 * @param sql - Texto de una sentencia, tal como lo pasa la migración.
 * @returns `true` si se puede compilar; `false` si la primera palabra está fuera de la lista, no hay ninguna o el texto
 * tiene un NUL (SQLite cortaría ahí el texto y el resto quedaría sin revisar).
 */
export function isAllowedMigrationStatement(sql: string): boolean {
  if (sql.includes('\0')) return false;
  const rest = sql.slice(LEADING_NOISE.exec(sql)?.[0].length ?? 0);
  const word = FIRST_WORD.exec(rest)?.[0].toLowerCase();
  return word !== undefined && ALLOWED_VERBS.has(word);
}
