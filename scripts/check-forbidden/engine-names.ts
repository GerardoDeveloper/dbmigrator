// Nombres de motores que no pueden aparecer en src/ fuera de src/backend/plugins y src/backend/drivers (T007, Art. II).
// Se excluyen a propósito «access» y «excel»: son palabras comunes en identificadores («accessToken») y en castellano
// («excelente»); detectarlos daría falsos positivos en todo el código. Sus plugins viven igual en plugins/ y drivers/.
const ENGINE_NAMES: readonly string[] = [
  'postgresql',
  'postgres',
  'mysql',
  'mariadb',
  'mssql',
  'sqlserver',
  'sql server',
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

// El más largo primero para que la alternancia prefiera «postgresql» sobre «postgres».
const ENGINE_PATTERN = new RegExp(
  [...ENGINE_NAMES]
    .sort((a, b) => b.length - a.length)
    .map((name) => name.replace(' ', String.raw`\s+`))
    .join('|'),
  'gi',
);

const isAlphanumeric = (char: string): boolean => /[A-Za-z0-9]/.test(char);
const isUpper = (char: string): boolean => /[A-Z]/.test(char);
const isLowerOrDigit = (char: string): boolean => /[a-z0-9]/.test(char);

// Borde izquierdo: inicio, un no alfanumérico o un cambio de minúscula a mayúscula (camelCase: «isPostgres»).
function hasLeftBoundary(text: string, start: number): boolean {
  const previous = text.charAt(start - 1);
  const first = text.charAt(start);
  return previous === '' || !isAlphanumeric(previous) || (isLowerOrDigit(previous) && isUpper(first));
}

// Borde derecho: fin, un no alfanumérico, una mayúscula (camelCase: «mysqlDriver») o un dígito de versión («mysql8»).
function hasRightBoundary(text: string, end: number): boolean {
  const next = text.charAt(end);
  return next === '' || !/[a-z]/.test(next);
}

// Complejidad: O(n), n = largo de la línea (una pasada de la expresión regular, alternativas en número fijo).
export function findEngineName(line: string): string | undefined {
  for (const match of line.matchAll(ENGINE_PATTERN)) {
    const end = match.index + match[0].length;
    if (hasLeftBoundary(line, match.index) && hasRightBoundary(line, end)) {
      return match[0];
    }
  }
  return undefined;
}
