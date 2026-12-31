// Nombres de motores que no pueden aparecer en src/ fuera de src/backend/plugins y src/backend/drivers (T007, Art. II),
// ni dentro de las carpetas lib de ningún lenguaje (015 T033(e)).
// Se excluyen a propósito «access» y «excel»: son palabras comunes en identificadores («accessToken») y en castellano
// («excelente»); detectarlos daría falsos positivos en todo el código. Sus plugins viven igual en plugins/ y drivers/.
// «pg» (el paquete de PostgreSQL) es demasiado corto para buscarlo dentro de un texto: solo cuenta como identificador
// o como nombre de módulo completo (ver namesPg).
/**
 * Nombres de motores de base de datos que no pueden aparecer en `src/` fuera de los plugins y los drivers.
 *
 * Es la lista fuente de TypeScript. Su copia en Python (`ENGINE_NAMES` de `scripts/dev/rust_layout.py`, que
 * `check-rust.py` usa para los crates de Rust) no se mantiene sola: `tests/unit/tooling/check-rust.hidden.test.ts`
 * compara las dos listas ordenadas y falla si difieren. Un cambio acá va con el mismo cambio allá.
 *
 * Por qué: un nombre de motor fuera de plugins y drivers rompe la separación de capas (Art. II, FR-042). El orden de
 * la lista no importa; la prueba compara sin orden.
 */
export const ENGINE_NAMES: readonly string[] = [
  'postgresql',
  'postgres',
  'mysql',
  'mariadb',
  'mssql',
  'sql server',
  'oracledb',
  'oracle',
  'sqlite',
  'mongodb',
  'mongo',
  'db2',
  'informix',
  'sybase',
  'sap ase',
  'teradata',
  'hana',
  'firebird',
  'dbase',
  'foxpro',
  'aurora',
  'azure sql',
];

// Entre las dos palabras de un nombre compuesto: espacios, un guion, un guion bajo o nada («SQL_SERVER», «sqlServer»).
const WORD_SEPARATOR = String.raw`(?:\s+|[_-])?`;

// El más largo primero para que la alternancia prefiera «postgresql» sobre «postgres» y «oracledb» sobre «oracle».
const ENGINE_PATTERN = new RegExp(
  [...ENGINE_NAMES]
    .sort((a, b) => b.length - a.length)
    .map((name) => name.replace(' ', WORD_SEPARATOR))
    .join('|'),
  'gi',
);

const PG_NAME = /^pg(?:\/|$)/i;
const NO_NAMES: ReadonlySet<string> = new Set();

/**
 * Indica si un carácter es una letra o un dígito ASCII.
 *
 * @param char - Un carácter.
 * @returns `true` si `char` es `A-Z`, `a-z` o `0-9`.
 */
const isAlphanumeric = (char: string): boolean => /[A-Za-z0-9]/.test(char);
/**
 * Indica si un carácter es una mayúscula ASCII.
 *
 * @param char - Un carácter.
 * @returns `true` si `char` es `A-Z`.
 */
const isUpper = (char: string): boolean => /[A-Z]/.test(char);
/**
 * Indica si un carácter es una minúscula o un dígito ASCII.
 *
 * @param char - Un carácter.
 * @returns `true` si `char` es `a-z` o `0-9`.
 */
const isLowerOrDigit = (char: string): boolean => /[a-z0-9]/.test(char);

/**
 * Forma canónica de un nombre para compararlo con la lista de nombres permitidos.
 *
 * @param name - Nombre tal como aparece en el texto.
 * @returns Minúsculas y sin espacios, guiones ni guiones bajos («SQL_Server» → `sqlserver`).
 */
const canonical = (name: string): string => name.toLowerCase().replace(/[\s_-]/g, '');

/**
 * Indica si una coincidencia empieza en un límite de palabra.
 *
 * @param text - Texto completo donde se buscó.
 * @param start - Posición del primer carácter de la coincidencia.
 * @returns `true` si no hay un carácter alfanumérico antes, o si hay un cambio de minúscula a mayúscula
 * (camelCase: «isPostgres»).
 */
function hasLeftBoundary(text: string, start: number): boolean {
  const previous = text.charAt(start - 1);
  const first = text.charAt(start);
  return previous === '' || !isAlphanumeric(previous) || (isLowerOrDigit(previous) && isUpper(first));
}

/**
 * Indica si una coincidencia termina en un límite de palabra.
 *
 * @param text - Texto completo donde se buscó.
 * @param end - Posición del carácter siguiente a la coincidencia.
 * @returns `true` si el siguiente carácter no es una minúscula. Así «mysqlDriver» y «mysql8» cuentan, y
 * «mysqlite» no.
 */
function hasRightBoundary(text: string, end: number): boolean {
  return !/[a-z]/.test(text.charAt(end));
}

/**
 * Un nombre de motor hallado en un texto y su posición.
 */
export interface EngineMatch {
  /** Texto tal como aparece en el original, sin normalizar. */
  readonly name: string;
  /** Índice del primer carácter de la coincidencia dentro del texto. */
  readonly index: number;
}

/**
 * Busca el primer nombre de motor de un texto que no esté en la lista de tolerados.
 *
 * @param text - Texto a revisar (un nombre de archivo, una línea o un comentario).
 * @param ignored - Nombres tolerados, en forma canónica. Vacío por defecto: todo nombre cuenta.
 * @returns La primera coincidencia con límites de palabra, o `undefined` si no hay ninguna.
 *
 * Por qué: los límites de palabra evitan falsos positivos como «oracle» dentro de otra palabra.
 * Complejidad: O(n), n = largo del texto (una pasada de la expresión regular, alternativas en número fijo).
 */
export function findEngineMatch(text: string, ignored: ReadonlySet<string> = NO_NAMES): EngineMatch | undefined {
  for (const match of text.matchAll(ENGINE_PATTERN)) {
    const end = match.index + match[0].length;
    const bounded = hasLeftBoundary(text, match.index) && hasRightBoundary(text, end);
    if (bounded && !ignored.has(canonical(match[0]))) {
      return { name: match[0], index: match.index };
    }
  }
  return undefined;
}

/**
 * Igual que findEngineMatch, pero devuelve solo el nombre hallado.
 *
 * @param text - Texto a revisar.
 * @param ignored - Nombres tolerados, en forma canónica.
 * @returns El nombre del motor, o `undefined` si no hay ninguno.
 */
export function findEngineName(text: string, ignored: ReadonlySet<string> = NO_NAMES): string | undefined {
  return findEngineMatch(text, ignored)?.name;
}

/**
 * Indica si un texto es «pg» como identificador completo o como módulo («pg», «pg/lib/client.js»).
 *
 * @param text - Identificador, literal de módulo o segmento de ruta.
 * @returns `true` si el texto empieza con «pg» seguido de una barra o termina ahí.
 *
 * Por qué: «pg» es demasiado corto para buscarlo como subcadena; solo cuenta como nombre completo.
 */
export function namesPg(text: string): boolean {
  return PG_NAME.test(text);
}

// Donde los nombres de motores están permitidos (T007; 015 T033(e) se alinea).
const ALLOWED_PREFIXES: readonly string[] = ['src/backend/plugins/', 'src/backend/drivers/'];
// Carpetas lib de los cuatro lenguajes (015 FR-042, T033(e)): ganan sobre ALLOWED_PREFIXES, porque las de Go y Java
// viven dentro de src/backend/drivers/ y un módulo genérico no nombra motores.
const LIB_PREFIXES: readonly string[] = [
  'src/backend/lib/',
  'src/backend/drivers/go/internal/lib/',
  'src/backend/drivers/jvm/lib/',
  'src/backend/shell/crates/',
];

/**
 * Indica si un archivo está dentro de una carpeta lib de alguno de los cuatro lenguajes.
 *
 * @param relativePath - Ruta del archivo desde la raíz, con barras «/», ya normalizada (sin `./` ni `..`): una ruta
 * sin normalizar no empieza con el prefijo y da `false`.
 * @returns `true` si la ruta empieza con uno de los prefijos de `LIB_PREFIXES`. No mira si el archivo existe.
 *
 * Por qué: un módulo genérico de lib no nombra motores en ningún lenguaje (FR-042). `ignoredEngines` usa esta
 * decisión para no tolerar ningún nombre ahí, y `scan.ts` la usa para revisar los `.toml` de esas carpetas, que no
 * son código y de otro modo quedan fuera del control.
 * Complejidad: O(1) (lista fija de prefijos).
 */
export function inLibFolder(relativePath: string): boolean {
  return LIB_PREFIXES.some((prefix) => relativePath.startsWith(prefix));
}

// El almacén propio de la app es SQLite (§5, feature 002, T042): solo ese nombre y solo en esas dos carpetas.
const APP_STORE_PREFIXES: readonly string[] = [
  'src/backend/infrastructure/app-db/',
  'src/backend/infrastructure/trace-store/',
];
const APP_STORE_ENGINES: ReadonlySet<string> = new Set(['sqlite']);

/**
 * Devuelve los nombres de motor que se toleran en un archivo, según su ruta.
 *
 * @param relativePath - Ruta del archivo desde la raíz, con barras «/».
 * @returns Los nombres tolerados (solo SQLite en el almacén de la app), vacío si el archivo no puede usar
 * ninguno (también en las carpetas lib, aunque estén dentro de drivers), o `undefined` si la regla de motores no
 * aplica: fuera de `src/`, o en plugins y drivers fuera de sus carpetas lib.
 *
 * Por qué: Art. II reserva los nombres de motor para plugins y drivers; el almacén propio de la app es SQLite; un
 * módulo genérico de lib no nombra motores en ningún lenguaje (FR-042).
 * Complejidad: O(1) (listas fijas de prefijos).
 */
export function ignoredEngines(relativePath: string): ReadonlySet<string> | undefined {
  if (inLibFolder(relativePath)) {
    return NO_NAMES;
  }
  const inSrc = relativePath.startsWith('src/');
  if (!inSrc || ALLOWED_PREFIXES.some((prefix) => relativePath.startsWith(prefix))) {
    return undefined;
  }
  return APP_STORE_PREFIXES.some((prefix) => relativePath.startsWith(prefix)) ? APP_STORE_ENGINES : NO_NAMES;
}

/**
 * Busca un nombre de motor en la ruta de un archivo: en las carpetas o en el nombre.
 *
 * @param relativePath - Ruta del archivo desde la raíz.
 * @param ignored - Nombres tolerados para esa ruta (ver ignoredEngines).
 * @returns El nombre hallado, o `undefined` si la ruta no nombra un motor. Un segmento «pg» cuenta como `pg`.
 *
 * Complejidad: O(p), p = largo de la ruta.
 */
export function engineInPath(relativePath: string, ignored: ReadonlySet<string>): string | undefined {
  const named = findEngineName(relativePath, ignored);
  if (named !== undefined) {
    return named;
  }
  return relativePath.split(/[/._-]/).some(namesPg) ? 'pg' : undefined;
}
