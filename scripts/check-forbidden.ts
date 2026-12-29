// check:forbidden (001 T007, §28.5): falla si el código tiene marcadores de pendiente, pruebas enfocadas o salteadas,
// salida por consola, directivas que apagan el compilador o ESLint sin justificación, nombres de motores fuera de
// plugins/drivers, o un driver sin su ADR. Uso: node scripts/check-forbidden.ts [--root <dir>]. Salida: 0 sin
// violaciones; 1 con la lista «archivo:línea: [regla] mensaje» en stderr.
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { checkDriverAdrs } from './check-forbidden/driver-adr.ts';
import { scanFile, scannedFiles } from './check-forbidden/scan.ts';
import { compareViolations, formatViolation, type Violation } from './check-forbidden/types.ts';

function collectViolations(root: string): Violation[] {
  const violations: Violation[] = [];
  let files = 0;
  for (const file of scannedFiles(root)) {
    files += 1;
    violations.push(...scanFile(root, file));
  }
  violations.push(...checkDriverAdrs(root));
  process.stdout.write(`check:forbidden: ${String(files)} archivos revisados en ${root}\n`);
  return violations.sort(compareViolations);
}

function main(): void {
  const { values } = parseArgs({ options: { root: { type: 'string' } } });
  const root = resolve(values.root ?? process.cwd());
  const violations = collectViolations(root);
  if (violations.length === 0) {
    process.stdout.write('check:forbidden: sin violaciones\n');
    return;
  }
  process.stderr.write(violations.map(formatViolation).join('\n') + '\n');
  process.stderr.write(`check:forbidden: ${String(violations.length)} violación(es)\n`);
  process.exitCode = 1;
}

main();
