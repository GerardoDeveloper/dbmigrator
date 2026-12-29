// Nombres de motores que no pueden aparecer en src/ fuera de src/backend/plugins y src/backend/drivers (T007, Art. II).
// Se excluyen a propósito «access» y «excel»: son palabras comunes en identificadores («accessToken») y en castellano
// («excelente»); detectarlos daría falsos positivos en todo el código. Sus plugins viven igual en plugins/ y drivers/.
// «pg» (el paquete de PostgreSQL) es demasiado corto para buscarlo dentro de un texto: solo cuenta como identificador
// o como nombre de módulo completo (ver namesPg).
const ENGINE_NAMES: readonly string[] = [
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

const isAlphanumeric = (char: string): boolean => /[A-Za-z0-9]/.test(char);
const isUpper = (char: string): boolean => /[A-Z]/.test(char);
const isLowerOrDigit = (char: string): boolean => /[a-z0-9]/.test(char);

// Forma canónica para comparar con la lista de nombres permitidos: minúsculas y sin separadores.
const canonical = (name: string): string => name.toLowerCase().replace(/[\s_-]/g, '');

// Borde izquierdo: inicio, un no alfanumérico o un cambio de minúscula a mayúscula (camelCase: «isPostgres»).
function hasLeftBoundary(text: string, start: number): boolean {
  const previous = text.charAt(start - 1);
  const first = text.charAt(start);
  return previous === '' || !isAlphanumeric(previous) || (isLowerOrDigit(previous) && isUpper(first));
}

// Borde derecho: fin, un no alfanumérico, una mayúscula (camelCase: «mysqlDriver») o un dígito de versión («mysql8»).
function hasRightBoundary(text: string, end: number): boolean {
  return !/[a-z]/.test(text.charAt(end));
}

export interface EngineMatch {
  readonly name: string;
  readonly index: number;
}

// Primer nombre de motor de `text` que no está en `ignored` (forma canónica), con su posición.
// Complejidad: O(n), n = largo del texto (una pasada de la expresión regular, alternativas en número fijo).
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

export function findEngineName(text: string, ignored: ReadonlySet<string> = NO_NAMES): string | undefined {
  return findEngineMatch(text, ignored)?.name;
}

// «pg» como identificador completo o como módulo («pg», «pg/lib/client.js»).
export function namesPg(text: string): boolean {
  return PG_NAME.test(text);
}

// Donde los nombres de motores están permitidos (T007; 015 T033(e) se alinea).
const ALLOWED_PREFIXES: readonly string[] = ['src/backend/plugins/', 'src/backend/drivers/'];

// El almacén propio de la app es SQLite (§5, feature 002, T042): solo ese nombre y solo en esas dos carpetas.
const APP_STORE_PREFIXES: readonly string[] = [
  'src/backend/infrastructure/app-db/',
  'src/backend/infrastructure/trace-store/',
];
const APP_STORE_ENGINES: ReadonlySet<string> = new Set(['sqlite']);

// Nombres que se toleran en `relativePath`, o undefined si la regla de motores no aplica al archivo (fuera de src/,
// o en plugins y drivers). Complejidad: O(1) (listas fijas de prefijos).
export function ignoredEngines(relativePath: string): ReadonlySet<string> | undefined {
  const inSrc = relativePath.startsWith('src/');
  if (!inSrc || ALLOWED_PREFIXES.some((prefix) => relativePath.startsWith(prefix))) {
    return undefined;
  }
  return APP_STORE_PREFIXES.some((prefix) => relativePath.startsWith(prefix)) ? APP_STORE_ENGINES : NO_NAMES;
}

// Motor nombrado por la ruta del archivo (carpetas o nombre), o undefined.
// Complejidad: O(p), p = largo de la ruta.
export function engineInPath(relativePath: string, ignored: ReadonlySet<string>): string | undefined {
  const named = findEngineName(relativePath, ignored);
  if (named !== undefined) {
    return named;
  }
  return relativePath.split(/[/._-]/).some(namesPg) ? 'pg' : undefined;
}
