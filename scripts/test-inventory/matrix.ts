import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export const START_MARKER = '<!-- inventario:inicio -->';
export const END_MARKER = '<!-- inventario:fin -->';

export interface MatrixRow {
  readonly id: string;
  readonly location: string;
  readonly tests: readonly string[];
  readonly exception: string | undefined;
}

// Barra vertical escapada: un nombre o motivo con «|» no rompe la tabla de Markdown.
const cell = (text: string): string => text.replaceAll('|', String.raw`\|`);

function rowStatus(row: MatrixRow): string {
  if (row.tests.length > 0) {
    return row.tests.map((test) => `\`${test}\``).join('<br>');
  }
  return row.exception === undefined ? '**sin prueba**' : `excepción: ${cell(row.exception)}`;
}

// Bloque generado: sin fecha ni datos del equipo, para que dos corridas sobre el mismo código den el mismo texto.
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

// Reemplaza solo el bloque entre las marcas y conserva el resto del archivo. Si el archivo no existe, lo crea con
// las marcas. Errores: lanza si faltan las marcas, si se repiten o si están en orden inverso (no pisa un archivo que no reconoce).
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
