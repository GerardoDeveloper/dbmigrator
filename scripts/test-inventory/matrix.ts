import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

/** Marca de inicio del bloque generado en `TEST_MATRIX.md`. Debe aparecer una sola vez. */
export const START_MARKER = '<!-- inventario:inicio -->';
/** Marca de fin del bloque generado en `TEST_MATRIX.md`. Debe aparecer una sola vez, después de la de inicio. */
export const END_MARKER = '<!-- inventario:fin -->';

/**
 * Una fila de la matriz: un símbolo, dónde se declara y quién lo prueba.
 */
export interface MatrixRow {
  /** Identificador estable, «ruta#nombre». */
  readonly id: string;
  /** Ruta y línea de la declaración, «ruta:línea». */
  readonly location: string;
  /** Archivos de prueba que lo referencian, ordenados. Vacío si no tiene prueba. */
  readonly tests: readonly string[];
  /** Motivo de la excepción, o `undefined` si el símbolo no tiene excepción. */
  readonly exception: string | undefined;
}

/**
 * Escapa el texto para una celda de tabla de Markdown.
 *
 * @param text - Texto de la celda.
 * @returns El texto con cada «|» escapado. Sin eso, un nombre o motivo con «|» rompe la tabla.
 */
const cell = (text: string): string => text.replaceAll('|', String.raw`\|`);

/**
 * Arma el texto de la columna de pruebas de una fila.
 *
 * @param row - Fila a describir.
 * @returns Las pruebas en código (separadas por `<br>`), la excepción o la marca «sin prueba».
 */
function rowStatus(row: MatrixRow): string {
  if (row.tests.length > 0) {
    return row.tests.map((test) => `\`${test}\``).join('<br>');
  }
  return row.exception === undefined ? '**sin prueba**' : `excepción: ${cell(row.exception)}`;
}

/**
 * Genera el bloque de la matriz: encabezado con totales y una tabla con una fila por símbolo.
 *
 * @param rows - Filas del inventario, ya ordenadas.
 * @returns El texto del bloque, sin las marcas.
 *
 * Por qué: no lleva fecha ni datos del equipo. Dos corridas sobre el mismo código dan el mismo texto, así el
 * control no marca cambios falsos.
 */
export function renderMatrix(rows: readonly MatrixRow[]): string {
  const covered = rows.filter((row) => row.tests.length > 0).length;
  const excepted = rows.filter((row) => row.tests.length === 0 && row.exception !== undefined).length;
  const missing = rows.length - covered - excepted;
  const lines = [
    `Generado por \`npm run test:inventory\` (§16.7); no editar a mano entre las marcas.`,
    '',
    `Símbolos: ${String(rows.length)} · con prueba: ${String(covered)} · excepciones: ${String(excepted)} · sin prueba: ${String(missing)}`,
    '',
    '| Símbolo | Declaración | Pruebas que lo referencian |',
    '|---|---|---|',
    ...rows.map((row) => `| \`${cell(row.id.split('#')[1] ?? row.id)}\` | \`${row.location}\` | ${rowStatus(row)} |`),
  ];
  return lines.join('\n');
}

const SKELETON = `# Matriz de pruebas\n\n${START_MARKER}\n${END_MARKER}\n`;

/**
 * Reemplaza el bloque entre las marcas de la matriz y conserva el resto del archivo.
 *
 * @param filePath - Ruta de `TEST_MATRIX.md`.
 * @param block - Bloque nuevo, sin las marcas.
 * @throws {Error} Si faltan las marcas, si se repiten o si están en orden inverso.
 *
 * Efectos: escribe el archivo. Si no existe, lo crea con las marcas y crea sus carpetas. Por qué: no pisa
 * un archivo cuyas marcas no reconoce, porque podría ser un documento ajeno.
 */
export function writeMatrix(filePath: string, block: string): void {
  const current = existsSync(filePath) ? readFileSync(filePath, 'utf8') : SKELETON;
  const start = current.indexOf(START_MARKER);
  const end = current.indexOf(END_MARKER);
  // Una marca repetida dejaría un segundo bloque viejo que parece vigente: se exige exactamente una de cada una.
  const repeated = current.includes(START_MARKER, start + 1) || current.includes(END_MARKER, end + 1);
  if (start === -1 || end === -1 || end < start || repeated) {
    throw new Error(`${filePath} no tiene las marcas ${START_MARKER} y ${END_MARKER} una sola vez y en orden`);
  }
  const before = current.slice(0, start + START_MARKER.length);
  const after = current.slice(end);
  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, `${before}\n${block}\n${after}`);
}
