// check:forbidden (001 T007, §28.5): falla si el código tiene marcadores de pendiente, pruebas enfocadas o salteadas,
// salida por consola a stdout, directivas que apagan el compilador, desactivaciones de ESLint sin justificación o
// configuración de ESLint en comentarios, nombres de motores fuera de plugins/drivers o dentro de una carpeta lib (en
// el código o en la ruta), enlaces simbólicos que salen del repositorio, un driver sin su ADR, o un módulo de
// src/backend/lib/ sin pruebas propias o sin README.md, o un archivo suelto fuera de un módulo (015 T033), un
// componente de src/frontend/shared-ui/ sin su prueba aislada (015 T032), un email en un User-Agent, una cabecera o una
// URL (015 T026, también en .github/, docker/, .devcontainer/ e infra/), un singleton global en src/ (015 T029), o un puerto
// que escribe en una base con un miembro sin el permiso de OperationAuthorizer, o un permiso fabricado con una aserción
// de tipo (001 T059, NC-001.9), o un juego de vectores dorados fuera de tests/golden/ o cuyos vectores cambiaron sin
// subir su versión (001 T054, FR-028). Uso: node
// scripts/check-forbidden.ts [--root <dir>]. Salida: 0 sin violaciones; 1 con la lista «archivo:línea: [regla] mensaje»
// en stderr.
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { checkDriverAdrs } from './check-forbidden/driver-adr.ts';
import { checkGoldenManifest } from './check-forbidden/golden-manifest.ts';
import { checkLibModules } from './check-forbidden/lib-modules.ts';
import { checkOperationAuthorization } from './check-forbidden/operation-authorization.ts';
import { scanFile, scanRequestText } from './check-forbidden/scan.ts';
import { checkSharedUiComponents } from './check-forbidden/shared-ui-components.ts';
import { compareViolations, formatViolation, type Violation } from './check-forbidden/types.ts';
import { repositoryFiles, requestTextFiles } from './check-forbidden/walk.ts';

// Violaciones que se listan: más allá, la lista no ayuda a nadie y se resume con el total. El total siempre es exacto.
const MAX_LISTED = 1000;

/**
 * Revisa todos los archivos del repositorio y junta sus violaciones.
 *
 * @param root - Raíz absoluta del repositorio. Las rutas del informe son relativas a ella.
 * @returns Las violaciones ordenadas por archivo, línea y regla. Vacío si el repositorio cumple.
 *
 * Efectos: lee los archivos revisables y escribe en stdout la cantidad revisada. Revisa todo antes de
 * devolver: una lista parcial obligaría a corregir de a una violación por corrida.
 */
function collectViolations(root: string): Violation[] {
  const violations: Violation[] = [];
  /**
   * Acumula una violación en la lista del CLI. No la filtra ni la ordena.
   *
   * @param violation - Violación ya armada por el revisor.
   */
  const report = (violation: Violation): void => {
    violations.push(violation);
  };
  let files = 0;
  for (const absolutePath of repositoryFiles(root, report)) {
    files += 1;
    scanFile({ root, absolutePath }, report);
  }
  for (const absolutePath of requestTextFiles(root, report)) {
    files += 1;
    scanRequestText({ root, absolutePath }, report);
  }
  checkDriverAdrs(root, report);
  checkLibModules(root, report);
  checkGoldenManifest(root, report);
  checkSharedUiComponents(root, report);
  checkOperationAuthorization(root, report);
  process.stdout.write(`check:forbidden: ${String(files)} archivos revisados en ${root}\n`);
  return violations.sort(compareViolations);
}

/**
 * Escribe las violaciones en stderr, una por línea, con el total al final.
 *
 * @param violations - Violaciones ya ordenadas. Solo las primeras `MAX_LISTED` se listan.
 *
 * Efectos: escribe en stderr. El total informado es el exacto aunque no se liste todo: una lista de miles
 * de líneas no ayuda a corregir.
 */
function writeViolations(violations: readonly Violation[]): void {
  process.stderr.write(violations.slice(0, MAX_LISTED).map(formatViolation).join('\n') + '\n');
  const omitted = violations.length - MAX_LISTED;
  if (omitted > 0) {
    process.stderr.write(`check:forbidden: ${String(omitted)} violación(es) más sin listar\n`);
  }
  process.stderr.write(`check:forbidden: ${String(violations.length)} violación(es)\n`);
}

/**
 * Punto de entrada del CLI: lee `--root`, revisa el repositorio y fija el código de salida.
 *
 * Código de salida: 0 sin violaciones; 1 si hay alguna. Un fallo al leer un archivo no se captura: la
 * corrida termina con su error y nunca se informa como «sin violaciones».
 */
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
