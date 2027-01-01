// Lista cerrada de lo que una migración de la App DB puede ejecutar (001 T042, §26.1 paso 4: «cada una en
// transacción»). Se decide sobre el texto **antes** de compilarlo, porque SQLite aplica varios PRAGMA al compilarlos
// (`query_only`, `writable_schema`…) y otros cambian la conexión o la cabecera sin que un ROLLBACK los deshaga. Es una
// lista de lo permitido (L-020): todo verbo o PRAGMA que no figura se rechaza, también los que SQLite sume mañana.

/** Verbos con los que puede empezar una sentencia de migración: DDL, DML, consultas y `REINDEX`. */
const ALLOWED_VERBS: ReadonlySet<string> = new Set([
  'alter',
  'create',
  'delete',
  'drop',
  'insert',
  'pragma',
  'reindex',
  'replace',
  'select',
  'update',
  'values',
  'with',
]);

/** PRAGMA de consulta: solo leen, no cambian la conexión ni la base, con o sin argumento. */
const QUERY_PRAGMAS: ReadonlySet<string> = new Set([
  'foreign_key_check',
  'foreign_key_list',
  'index_info',
  'index_list',
  'index_xinfo',
  'integrity_check',
  'page_count',
  'quick_check',
  'table_info',
  'table_list',
  'table_xinfo',
]);

/** Ajustes de conexión que se pueden fijar con `= <entero>` porque `applyMigration` los restaura y lo comprueba. */
const RESTORED_SETTINGS: ReadonlySet<string> = new Set(['max_page_count']);

const PRAGMA_FUNCTION_PREFIX = 'pragma_';
const DIGITS = /^\d+$/u;
// Espacios según el tokenizador de SQLite (solo ASCII); todo byte no ASCII es parte de un identificador.
const SPACE = /[ \t\n\v\f\r]/u;
const WORD_CHAR = /[\w$]/u;
const FIRST_NON_ASCII = 0x80;

/** Pieza léxica: palabra suelta, identificador entre comillas, literal de texto o símbolo de un carácter. */
interface Token {
  readonly kind: 'word' | 'ident' | 'string' | 'symbol';
  readonly text: string;
}

/**
 * Dice si una sentencia de migración está en la lista cerrada. Rechaza el control de transacción (`BEGIN`, `COMMIT`,
 * `END`, `ROLLBACK`, `SAVEPOINT`, `RELEASE`), `ATTACH`, `DETACH`, `VACUUM`, `EXPLAIN`, todo PRAGMA fuera de
 * `QUERY_PRAGMAS` y `RESTORED_SETTINGS`, y toda función de tabla `pragma_*` fuera de `QUERY_PRAGMAS`. Los comentarios,
 * las mayúsculas, el prefijo de esquema y las comillas no cambian la decisión.
 *
 * Por qué sobre el texto: un PRAGMA rechazado después de `prepare` ya quedó aplicado en la conexión.
 *
 * Complejidad: O(s) en tiempo y memoria; s = largo del texto de la sentencia.
 *
 * @param sql - Texto de una sentencia, tal como lo pasa la migración.
 * @returns `true` si se puede compilar; `false` si está fuera de la lista o el texto no se puede leer (comillas sin
 * cerrar, un carácter NUL).
 */
export function isAllowedMigrationStatement(sql: string): boolean {
  const tokens = tokenize(sql);
  const first = tokens?.[0];
  if (tokens === undefined || first?.kind !== 'word' || !ALLOWED_VERBS.has(first.text)) return false;
  if (tokens.some(isForbiddenPragmaFunction)) return false;
  return first.text !== 'pragma' || isAllowedPragma(withoutFinalSemicolon(tokens.slice(1)));
}

/**
 * Dice si una pieza nombra una función de tabla `pragma_*` fuera de la lista. Mira también los literales de texto,
 * porque SQLite acepta `'nombre'` como identificador en algunos lugares.
 *
 * @param token - Pieza léxica.
 * @returns `true` si hay que rechazar la sentencia.
 */
function isForbiddenPragmaFunction(token: Token): boolean {
  if (token.kind === 'symbol' || !token.text.startsWith(PRAGMA_FUNCTION_PREFIX)) return false;
  return !QUERY_PRAGMAS.has(token.text.slice(PRAGMA_FUNCTION_PREFIX.length));
}

/**
 * Comprueba la forma de un PRAGMA: `[esquema.]consulta`, `[esquema.]consulta(arg)`, `ajuste` o `ajuste = entero`.
 * Un ajuste no lleva esquema: el mecanismo restaura solo el de la base principal.
 *
 * @param rest - Piezas después de `PRAGMA`, sin el `;` final.
 * @returns `true` si la forma y el nombre están permitidos.
 */
function isAllowedPragma(rest: readonly Token[]): boolean {
  const qualified = isSymbol(rest[1], '.');
  const name = qualified ? rest[2] : rest[0];
  if (name === undefined || !isName(name)) return false;
  const tail = rest.slice(qualified ? 3 : 1);
  if (QUERY_PRAGMAS.has(name.text)) return tail.length === 0 || isArgument(tail);
  return RESTORED_SETTINGS.has(name.text) && (tail.length === 0 || (!qualified && isIntegerAssignment(tail)));
}

/**
 * Dice si una pieza puede ser un nombre: palabra o identificador entre comillas.
 *
 * @param token - Pieza.
 * @returns `true` si es un nombre.
 */
function isName(token: Token): boolean {
  return token.kind === 'word' || token.kind === 'ident';
}

/**
 * Dice si las piezas son `( arg )` con un solo argumento que no es un símbolo.
 *
 * @param tail - Piezas después del nombre del PRAGMA.
 * @returns `true` si es un argumento entre paréntesis.
 */
function isArgument(tail: readonly Token[]): boolean {
  const [open, arg, close] = tail;
  return tail.length === 3 && isSymbol(open, '(') && arg?.kind !== 'symbol' && isSymbol(close, ')');
}

/**
 * Dice si las piezas son `= <entero sin signo>`.
 *
 * @param tail - Piezas después del nombre del PRAGMA.
 * @returns `true` si es una asignación de un entero.
 */
function isIntegerAssignment(tail: readonly Token[]): boolean {
  const [equals, value] = tail;
  return tail.length === 2 && isSymbol(equals, '=') && value?.kind === 'word' && DIGITS.test(value.text);
}

/**
 * Dice si una pieza es el símbolo dado.
 *
 * @param token - Pieza, o `undefined` si no hay.
 * @param text - Símbolo esperado.
 * @returns `true` si coincide.
 */
function isSymbol(token: Token | undefined, text: string): boolean {
  return token?.kind === 'symbol' && token.text === text;
}

/**
 * Saca el `;` final, que SQLite admite después de una sola sentencia.
 *
 * @param tokens - Piezas.
 * @returns Las mismas piezas sin el `;` del final.
 */
function withoutFinalSemicolon(tokens: readonly Token[]): readonly Token[] {
  return isSymbol(tokens.at(-1), ';') ? tokens.slice(0, -1) : tokens;
}

/**
 * Parte el texto en piezas, sin espacios ni comentarios. Las palabras y los identificadores se pasan a minúsculas
 * ASCII, como los compara SQLite.
 *
 * Complejidad: O(s) en tiempo y memoria; s = largo del texto.
 *
 * @param sql - Texto de la sentencia.
 * @returns Las piezas, o `undefined` si hay comillas sin cerrar o un NUL (SQLite cortaría ahí el texto).
 */
function tokenize(sql: string): readonly Token[] | undefined {
  const tokens: Token[] = [];
  let index = 0;
  while (index < sql.length) {
    const char = sql.charAt(index);
    if (char === '\0') return undefined;
    if (SPACE.test(char)) {
      index += 1;
    } else if (sql.startsWith('--', index) || sql.startsWith('/*', index)) {
      index = commentEnd(sql, index);
    } else {
      const read = readToken(sql, index);
      if (read === undefined) return undefined;
      // Acotado por el largo del texto: cada pieza consume al menos un carácter.
      tokens.push(read.token);
      index = read.end;
    }
  }
  return tokens;
}

/**
 * Fin de un comentario que empieza en `start`. Un `/*` sin cerrar llega al final, como en SQLite.
 *
 * @param sql - Texto.
 * @param start - Posición de `--` o `/*`.
 * @returns La posición siguiente al comentario.
 */
function commentEnd(sql: string, start: number): number {
  const line = sql.startsWith('--', start);
  const end = sql.indexOf(line ? '\n' : '*/', start + 2);
  if (end === -1) return sql.length;
  return end + (line ? 1 : 2);
}

/**
 * Lee la pieza que empieza en `start` (que no es espacio ni comentario).
 *
 * @param sql - Texto.
 * @param start - Posición.
 * @returns La pieza y la posición siguiente, o `undefined` si unas comillas no se cierran.
 */
function readToken(sql: string, start: number): { readonly token: Token; readonly end: number } | undefined {
  const char = sql.charAt(start);
  const closer = ({ '"': '"', '`': '`', '[': ']', "'": "'" } as const)[char];
  if (closer !== undefined) {
    const quoted = readQuoted(sql, start, closer);
    if (quoted === undefined) return undefined;
    const kind = char === "'" ? 'string' : 'ident';
    return { token: { kind, text: asciiLower(quoted.text) }, end: quoted.end };
  }
  if (!isWordChar(char)) return { token: { kind: 'symbol', text: char }, end: start + 1 };
  let end = start + 1;
  while (end < sql.length && isWordChar(sql.charAt(end))) end += 1;
  return { token: { kind: 'word', text: asciiLower(sql.slice(start, end)) }, end };
}

/**
 * Lee un texto entre comillas; el cierre duplicado es un cierre escapado (salvo en `[...]`, que no escapa).
 *
 * @param sql - Texto.
 * @param start - Posición de la comilla de apertura.
 * @param closer - Carácter de cierre.
 * @returns El contenido sin comillas y la posición siguiente, o `undefined` si no se cierra.
 */
function readQuoted(
  sql: string,
  start: number,
  closer: string,
): { readonly text: string; readonly end: number } | undefined {
  const parts: string[] = [];
  let from = start + 1;
  for (;;) {
    const close = sql.indexOf(closer, from);
    if (close === -1) return undefined;
    parts.push(sql.slice(from, close));
    if (closer === ']' || sql.charAt(close + 1) !== closer) return { text: parts.join(closer), end: close + 1 };
    from = close + 2;
  }
}

/**
 * Dice si un carácter forma parte de una palabra para SQLite: letras y dígitos ASCII, `_`, `$` y todo lo no ASCII.
 *
 * @param char - Un carácter.
 * @returns `true` si continúa una palabra.
 */
function isWordChar(char: string): boolean {
  return WORD_CHAR.test(char) || char.charCodeAt(0) >= FIRST_NON_ASCII;
}

/**
 * Pasa a minúsculas solo las letras ASCII, como compara SQLite; `toLowerCase` cambiaría letras no ASCII que SQLite
 * no iguala.
 *
 * @param text - Texto.
 * @returns El texto con `A`–`Z` en minúscula.
 */
function asciiLower(text: string): string {
  return text.replace(/[A-Z]/gu, (letter) => letter.toLowerCase());
}
