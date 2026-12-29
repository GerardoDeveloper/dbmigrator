// test:inventory (001 T007, §16.7): lista las funciones exportadas y los métodos públicos de src/, busca las pruebas
// que los referencian y escribe la tabla en documentation/TEST_MATRIX.md, solo entre las marcas del inventario.
// Uso: node scripts/test-inventory.ts [--root <dir>]. Salida: 0 si todo símbolo tiene prueba o excepción justificada;
// 1 si falta alguna, si una excepción quedó vieja o no tiene motivo, o si el archivo no tiene las marcas.
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { INVENTORY_EXCEPTIONS } from './test-inventory/exceptions.ts';
import { runInventory, type InventoryResult } from './test-inventory/inventory.ts';
import { renderMatrix, writeMatrix } from './test-inventory/matrix.ts';

const MATRIX_PATH = 'documentation/TEST_MATRIX.md';

/**
 * Convierte el resultado del inventario en los mensajes de problema que muestra el CLI.
 *
 * @param result - Resultado de `runInventory`.
 * @returns Una línea por símbolo sin prueba, excepción vieja o excepción sin motivo. Vacío si todo está bien.
 */
function problems(result: InventoryResult): string[] {
  return [
    ...result.missing.map((row) => `${row.location}: ${row.id} no tiene una prueba que lo referencie`),
    ...result.staleExceptions.map((id) => `excepción sin símbolo (borrala de la lista): ${id}`),
    ...result.unjustifiedExceptions.map((id) => `excepción sin motivo: ${id}`),
  ];
}

/**
 * Punto de entrada: arma el inventario, reescribe la matriz y fija el código de salida.
 *
 * Uso: `node scripts/test-inventory.ts [--root <dir>]`. Código de salida: 0 si todo símbolo tiene prueba o
 * excepción justificada; 1 si hay problemas o si `TEST_MATRIX.md` no tiene las marcas.
 *
 * Efectos: escribe `documentation/TEST_MATRIX.md`, solo entre las marcas, y escribe en stdout y stderr.
 */
function main(): void {
  const { values } = parseArgs({ options: { root: { type: 'string' } } });
  const root = resolve(values.root ?? process.cwd());
  const result = runInventory(root, INVENTORY_EXCEPTIONS);
  writeMatrix(join(root, MATRIX_PATH), renderMatrix(result.rows));
  process.stdout.write(`test:inventory: ${String(result.rows.length)} símbolos; matriz en ${MATRIX_PATH}\n`);
  const found = problems(result);
  if (found.length > 0) {
    process.stderr.write(found.join('\n') + '\n');
    process.stderr.write(`test:inventory: ${String(found.length)} problema(s)\n`);
    process.exitCode = 1;
  }
}

main();
