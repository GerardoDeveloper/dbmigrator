// check:forbidden (001 T007, §28.5): falla si el código tiene marcadores de pendiente, pruebas enfocadas o salteadas,
// salida por consola a stdout, directivas que apagan el compilador, desactivaciones de ESLint sin justificación o
// configuración de ESLint en comentarios, nombres de motores fuera de plugins/drivers (en el código o en la ruta),
// enlaces simbólicos que salen del repositorio, o un driver sin su ADR. Uso: node scripts/check-forbidden.ts
// [--root <dir>]. Salida: 0 sin violaciones; 1 con la lista «archivo:línea: [regla] mensaje» en stderr.
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { checkDriverAdrs } from './check-forbidden/driver-adr.ts';
import { scanFile } from './check-forbidden/scan.ts';
import { compareViolations, formatViolation, type Violation } from './check-forbidden/types.ts';
import { repositoryFiles } from './check-forbidden/walk.ts';

// Violaciones que se listan: más allá, la lista no ayuda a nadie y se resume con el total. El total siempre es exacto.
const MAX_LISTED = 1000;

function collectViolations(root: string): Violation[] {
  const violations: Violation[] = [];
  const report = (violation: Violation): void => {
    violations.push(violation);
  };
  let files = 0;
  for (const absolutePath of repositoryFiles(root, report)) {
    files += 1;
    scanFile({ root, absolutePath }, report);
  }
  checkDriverAdrs(root, report);
  process.stdout.write(`check:forbidden: ${String(files)} archivos revisados en ${root}\n`);
  return violations.sort(compareViolations);
}

function writeViolations(violations: readonly Violation[]): void {
  process.stderr.write(violations.slice(0, MAX_LISTED).map(formatViolation).join('\n') + '\n');
  const omitted = violations.length - MAX_LISTED;
  if (omitted > 0) {
    process.stderr.write(`check:forbidden: ${String(omitted)} violación(es) más sin listar\n`);
  }
  process.stderr.write(`check:forbidden: ${String(violations.length)} violación(es)\n`);
}

function main(): void {
  const { values } = parseArgs({ options: { root: { type: 'string' } } });
  const root = resolve(values.root ?? process.cwd());
  const violations = collectViolations(root);
  if (violations.length === 0) {
    process.stdout.write('check:forbidden: sin violaciones\n');
    return;
  }
  writeViolations(violations);
  process.exitCode = 1;
}

main();
