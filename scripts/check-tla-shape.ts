// Forma de los modelos de tla-ts (015 T034, FR-043): lo llama scripts/dev/test-tla.sh antes de correr tla, con todos
// los modelos en una sola invocación. La lógica está en check-tla-shape/.
// Uso: node scripts/check-tla-shape.ts <modelo>...
// Salida: por cada problema, una línea «<modelo>\t<problema>» en stdout. Código: 0 si todos tienen la forma permitida;
// 1 si alguno no; 2 sin argumentos o si un archivo no se puede leer (en stderr).
import { readFileSync } from 'node:fs';

import { checkModelShape } from './check-tla-shape/model-shape.ts';

const SHAPE_FAILED = 1;
const USAGE_ERROR = 2;

/**
 * Revisa cada modelo, en orden, y escribe sus problemas en stdout, uno por línea y sin tabuladores ni saltos de línea
 * adentro, porque test-tla.sh separa los campos con ellos. No lanza por un archivo ilegible: avisa en stderr, corta ahí
 * y devuelve 2.
 *
 * Complejidad: O(t) tiempo; t = largo total de los modelos. Memoria O(máx. modelo): lee uno a la vez.
 *
 * @param paths - Rutas de los modelos.
 * @returns El código de salida: 0, 1 o 2 (ver la cabecera).
 */
function main(paths: readonly string[]): number {
  if (paths.length === 0) {
    process.stderr.write('uso: node scripts/check-tla-shape.ts <modelo>...\n');
    return USAGE_ERROR;
  }
  let code = 0;
  for (const path of paths) {
    let text: string;
    try {
      text = readFileSync(path, 'utf8');
    } catch (error) {
      process.stderr.write(`check-tla-shape: no se puede leer ${path}: ${String(error)}\n`);
      return USAGE_ERROR;
    }
    for (const problem of checkModelShape(path, text).problems) {
      process.stdout.write(`${path}\t${problem.replaceAll(/[\t\n]/gu, ' ')}\n`);
      code = SHAPE_FAILED;
    }
  }
  return code;
}

process.exitCode = main(process.argv.slice(2));
