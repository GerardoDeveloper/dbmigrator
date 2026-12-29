// Mutation score por capa (§16.8): lee el reporte JSON de Stryker y compara cada capa con su umbral de
// scripts/quality-thresholds.ts. Una capa sin mutantes válidos solo se avisa (y no falla) si de verdad no tiene código:
// si todos sus mutantes son errores de compilación o de ejecución, o si tiene archivos .ts con código de ejecución que
// el reporte no incluye y que Stryker no tuvo en su entrada (mutation-score/scope.ts), la corrida está rota y falla.
// Un archivo de solo tipos (un puerto) no genera mutantes y Stryker 10.2 no lo lista: no cuenta (mutation-score/runtime.ts). Uso: node scripts/mutation-score.ts [reporte], desde la raíz del repositorio. Salida:
// 0 si todas cumplen; 1 si alguna no llega, si la corrida está rota, o si el reporte falta o es inválido.
import { readFileSync, statSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';

import { hasRuntimeCode } from './mutation-score/runtime.ts';
import { inScope, scopeOf, type ReportScope } from './mutation-score/scope.ts';
import { isMutatedSource, layerPrefix, parseReport, scoreLayers, type LayerScore } from './mutation-score/score.ts';
import { LAYER_THRESHOLDS } from './quality-thresholds.ts';
import { toPosixPath, walkFiles } from './tooling/files.ts';

const DEFAULT_REPORT = 'reports/mutation/mutation.json';

/** Datos de una corrida del control: la raíz del repositorio y lo que trae el reporte. */
interface Run {
  /** Raíz desde la que se corre el control (el directorio de trabajo). */
  readonly root: string;
  /** Archivos del reporte, relativos a la raíz y con «/». */
  readonly reported: ReadonlySet<string>;
  /** Archivos que Stryker tuvo en su entrada según el reporte (para los que no generaron mutantes). */
  readonly scope: ReportScope;
}

// Indica si un archivo de la capa falta del reporte sin explicación: no está, tiene código de ejecución (un puerto de
// solo tipos no genera mutantes) y Stryker no lo tuvo en su entrada (si lo tuvo y no está, no tenía nada que mutar).
// Efectos: lee el archivo solo si falta del reporte. Complejidad: O(c + g), c = caracteres del archivo, g = globs.
function isUnexplained(run: Run, file: string): boolean {
  const path = toPosixPath(run.root, file);
  if (!isMutatedSource(path) || run.reported.has(path) || !hasRuntimeCode(path, readFileSync(file, 'utf8'))) {
    return false;
  }
  return !inScope(run.scope, { path, modifiedAtMs: statSync(file).mtimeMs });
}

/**
 * Cuenta los archivos de una capa que Stryker debió mutar y no figuran en el reporte.
 *
 * @param run - Raíz y archivos del reporte.
 * @param score - Capa a revisar.
 * @returns Cantidad de archivos `.ts` de la capa que faltan en el reporte. `0` si la capa no tiene umbral.
 *
 * Por qué: una capa sin mutantes puede ser vacía o estar rota. Si tiene archivos y el reporte no los trae,
 * la corrida está rota y no se puede aprobar.
 * Complejidad: O(f), f = archivos de la carpeta de la capa (búsqueda en un Set).
 */
function unreportedSources(run: Run, score: LayerScore): number {
  const threshold = LAYER_THRESHOLDS.find((candidate) => candidate.layer === score.layer);
  if (threshold === undefined) {
    return 0;
  }
  let missing = 0;
  for (const file of walkFiles(join(run.root, layerPrefix(threshold)))) {
    missing += isUnexplained(run, file) ? 1 : 0;
  }
  return missing;
}

/**
 * Informa una capa sin score (sin mutantes válidos) y dice si su estado es aceptable.
 *
 * @param run - Corrida con la raíz y los archivos del reporte.
 * @param score - Capa sin score (`score.score` es `undefined`).
 * @returns `false` si hay mutantes con error y ningún válido, o si faltan archivos en el reporte. `true` si
 * la capa de verdad no tiene código (solo aviso).
 *
 * Efectos: escribe en stdout una línea «FALLA» o «AVISO».
 */
function reportUnscored(run: Run, score: LayerScore): boolean {
  if (score.errors > 0) {
    process.stdout.write(`FALLA: ${score.layer} con ${String(score.errors)} mutantes con error y ninguno válido\n`);
    return false;
  }
  const missing = unreportedSources(run, score);
  if (missing > 0) {
    process.stdout.write(`FALLA: ${score.layer} tiene ${String(missing)} archivo(s) fuera del reporte de Stryker\n`);
    return false;
  }
  process.stdout.write(`AVISO: ${score.layer} sin mutantes todavía (umbral ${String(score.minimum)} %)\n`);
  return true;
}

/**
 * Informa el score de una capa frente a su mínimo, o delega en `reportUnscored` si no hay score.
 *
 * @param run - Corrida con la raíz y los archivos del reporte.
 * @param score - Capa con su score y su mínimo.
 * @returns `true` si el score llega al mínimo, o si la capa no tiene score y `reportUnscored` la aprueba.
 *
 * Efectos: escribe en stdout una línea por capa.
 */
function reportScore(run: Run, score: LayerScore): boolean {
  if (score.score === undefined) {
    return reportUnscored(run, score);
  }
  const passed = score.score >= score.minimum;
  const verdict = passed ? 'ok' : 'FALLA';
  process.stdout.write(`${verdict}: ${score.layer} ${score.score.toFixed(2)} % (mínimo ${String(score.minimum)} %)\n`);
  return passed;
}

/**
 * Punto de entrada: lee el reporte de Stryker, calcula el score por capa y fija el código de salida.
 *
 * Uso: `node scripts/mutation-score.ts [reporte]`, desde la raíz. Sin argumento toma `DEFAULT_REPORT`.
 * Código de salida: 0 si todas las capas cumplen; 1 si alguna no llega, si la corrida está rota o si el
 * reporte falta o es inválido. Un reporte inválido lanza antes de calcular: no hay score parcial.
 */
function main(): void {
  const reportPath = process.argv[2] ?? DEFAULT_REPORT;
  const root = process.cwd();
  const json = readFileSync(reportPath, 'utf8');
  const statuses = parseReport(json);
  const reported = new Set([...statuses.keys()].map((file) => (isAbsolute(file) ? toPosixPath(root, file) : file)));
  const run: Run = { root, reported, scope: scopeOf(json, root, statSync(reportPath).mtimeMs) };
  const failed = scoreLayers(statuses, LAYER_THRESHOLDS).filter((score) => !reportScore(run, score)).length;
  process.exitCode = failed === 0 ? 0 : 1;
}

main();
