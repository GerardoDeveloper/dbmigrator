// Mutation score por capa (§16.8): lee el reporte JSON de Stryker y compara cada capa con su umbral de
// scripts/quality-thresholds.ts. Una capa sin mutantes válidos solo se avisa (y no falla) si de verdad no tiene código:
// si todos sus mutantes son errores de compilación o de ejecución, o si tiene archivos .ts con código de ejecución que
// el reporte no incluye y que Stryker no tuvo en su entrada (mutation-score/scope.ts), la corrida está rota y falla.
// Un archivo de solo tipos (un puerto) no genera mutantes y Stryker 10.2 no lo lista: no cuenta (mutation-score/runtime.ts). Uso: node scripts/mutation-score.ts [--write-baseline] [reporte], desde la raíz del repositorio. Salida:
// 0 si todas cumplen; 1 si alguna no llega, si la corrida está rota, o si el reporte falta o es inválido.
// Regla de «no bajar» (015 FR-012, T010): cada capa tampoco puede quedar debajo de su puntaje en
// scripts/mutation-baseline.json; con --write-baseline, una corrida aprobada sube la base (nunca la baja).
import { readFileSync, statSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';

import { raiseBaseline, readBaseline, roundScore, writeBaseline, type Baseline } from './mutation-score/baseline.ts';
import { hasRuntimeCode } from './mutation-score/runtime.ts';
import { inScope, scopeOf, type ReportScope } from './mutation-score/scope.ts';
import { isMutatedSource, layerPrefix, parseReport, scoreLayers, type LayerScore } from './mutation-score/score.ts';
import { LAYER_THRESHOLDS } from './quality-thresholds.ts';
import { toPosixPath, walkFiles } from './tooling/files.ts';

const DEFAULT_REPORT = 'reports/mutation/mutation.json';
const BASELINE_FILE = 'scripts/mutation-baseline.json';
const WRITE_FLAG = '--write-baseline';

/** Datos de una corrida del control: la raíz del repositorio y lo que trae el reporte. */
interface Run {
  /** Raíz desde la que se corre el control (el directorio de trabajo). */
  readonly root: string;
  /** Archivos del reporte, relativos a la raíz y con «/». */
  readonly reported: ReadonlySet<string>;
  /**
   * Alcance de la corrida de Stryker según el reporte: sus globs `mutate` y el momento en que se escribió. Sirve
   * para los archivos que no generaron mutantes, porque el reporte no los lista (ver mutation-score/scope.ts).
   */
  readonly scope: ReportScope;
  /** Último puntaje aprobado por capa (vacío si todavía no hay base). */
  readonly baseline: Baseline;
}

/**
 * Indica si un archivo de una capa falta en el reporte sin explicación.
 *
 * @param run - Raíz de la corrida, archivos del reporte y alcance de Stryker.
 * @param file - Ruta absoluta del archivo, como la da `walkFiles`.
 * @returns `true` si el archivo es fuente mutable, no figura en el reporte, tiene código de ejecución y Stryker no
 * lo tuvo en su entrada. `false` en cualquier otro caso.
 *
 * Efectos: lee el archivo solo si no figura en el reporte y, si tiene código de ejecución, consulta su fecha de
 * modificación.
 *
 * Por qué: un puerto de solo tipos no genera mutantes y no tiene por qué figurar. Si Stryker sí lo tuvo en su
 * entrada y no lo reporta, no había nada que mutar, y no es un faltante.
 * Complejidad: O(c + g); n = c + g, con c caracteres del archivo y g globs de `mutate`.
 */
function isUnexplained(run: Run, file: string): boolean {
  const path = toPosixPath(run.root, file);
  if (!isMutatedSource(path) || run.reported.has(path) || !hasRuntimeCode(path, readFileSync(file, 'utf8'))) {
    return false;
  }
  return !inScope(run.scope, { path, modifiedAtMs: statSync(file).mtimeMs });
}

/**
 * Cuenta los archivos de una capa que la corrida de Stryker dejó sin explicación.
 *
 * @param run - Raíz de la corrida, archivos del reporte y alcance de Stryker.
 * @param score - Capa a revisar.
 * @returns Cantidad de archivos `.ts` de la carpeta de la capa que cumplen `isUnexplained`. `0` si la capa no tiene
 * umbral.
 *
 * Por qué: una capa sin mutantes puede ser vacía o estar rota. Si tiene archivos con código que Stryker no tuvo en su
 * entrada, la configuración no alcanza el código y la corrida está rota: no se puede aprobar.
 * Complejidad: O(c + f·g); n = c + f·g, con c caracteres de los archivos sin reporte, f archivos de la capa y g globs.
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
 * Decide el estado de una capa sin score (sin mutantes válidos) y lo informa.
 *
 * @param run - Corrida con la raíz, los archivos del reporte y el alcance de Stryker.
 * @param score - Capa sin score (`score.score` es `undefined`).
 * @returns `false` si hay mutantes con error y ningún válido, o si la capa tiene archivos con código que Stryker no
 * tuvo en su entrada (ver `unreportedSources`). `true` si la capa de verdad no tiene código que mutar: solo avisa.
 *
 * Efectos: escribe en stdout una línea «FALLA» o «AVISO».
 *
 * Por qué: una capa sin score puede estar bien (no hay nada que mutar) o rota (todos sus mutantes dieron error, o la
 * configuración no alcanza sus archivos). Las dos rotas no se aprueban: una corrida rota no dice nada del código.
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
 * Informa el score de una capa frente a su mínimo y a su base, o delega en `reportUnscored` si no hay score.
 *
 * @param run - Corrida con la raíz, los archivos del reporte y la base.
 * @param score - Capa con su score y su mínimo.
 * @returns `true` si el score, redondeado a dos decimales, llega al mínimo y no queda debajo de la base de la capa
 * (cuando la tiene), o si la capa no tiene score y `reportUnscored` la aprueba.
 *
 * Efectos: escribe en stdout una línea por capa y, si bajó de su base, una segunda que lo dice.
 *
 * Por qué: el mínimo solo no impide que el puntaje baje entre versiones (FR-012).
 */
function reportScore(run: Run, score: LayerScore): boolean {
  if (score.score === undefined) {
    return reportUnscored(run, score);
  }
  const measured = roundScore(score.score);
  const base = run.baseline.get(score.layer);
  const passed = measured >= score.minimum && (base === undefined || measured >= base);
  const verdict = passed ? 'ok' : 'FALLA';
  const against = base === undefined ? '' : `, base ${base.toFixed(2)} %`;
  process.stdout.write(
    `${verdict}: ${score.layer} ${measured.toFixed(2)} % (mínimo ${String(score.minimum)} %${against})\n`,
  );
  if (base !== undefined && measured < base) {
    process.stdout.write(`FALLA: ${score.layer} bajó de su base: el puntaje no puede bajar entre versiones (FR-012)\n`);
  }
  return passed;
}

/**
 * Sube la base con los puntajes de una corrida aprobada, o avisa qué capas la superan.
 *
 * @param run - Corrida con la raíz y la base actual.
 * @param scores - Puntajes de todas las capas.
 * @param write - `true` para escribir la base nueva; `false`, solo avisar.
 *
 * Efectos: con `write`, reemplaza `BASELINE_FILE` y lo informa en stdout; sin él, escribe en stdout una línea por
 * cada capa cuya base nueva difiere de la actual, incluidas las que todavía no tenían base.
 *
 * Por qué: la base es un archivo versionado y solo cambia si alguien lo pide. No comprueba que la corrida haya
 * aprobado: eso lo hace quien llama.
 */
function updateBaseline(run: Run, scores: readonly LayerScore[], write: boolean): void {
  const raised = raiseBaseline(run.baseline, scores);
  if (write) {
    writeBaseline(join(run.root, BASELINE_FILE), raised);
    process.stdout.write(`base de mutación escrita en ${BASELINE_FILE}\n`);
    return;
  }
  for (const [layer, value] of raised) {
    if (run.baseline.get(layer) !== value) {
      process.stdout.write(
        `AVISO: ${layer} subió a ${value.toFixed(2)} %: corré con ${WRITE_FLAG} y versioná la base\n`,
      );
    }
  }
}

/**
 * Punto de entrada: lee el reporte de Stryker, calcula el score por capa y fija el código de salida.
 *
 * Uso: `node scripts/mutation-score.ts [--write-baseline] [reporte]`, desde la raíz. Sin reporte toma
 * `DEFAULT_REPORT`.
 * Código de salida: 0 si todas las capas cumplen; 1 si alguna no llega a su mínimo o a su base, si la corrida está
 * rota o si el reporte o la base son inválidos, o falta el reporte. Un reporte o una base inválidos lanzan antes de
 * calcular: no hay score parcial. Si falta la base, avisa y rigen solo los mínimos.
 *
 * Efectos: escribe en stdout. Con `--write-baseline` y todas las capas aprobadas, reemplaza `BASELINE_FILE`.
 */
function main(): void {
  const args = process.argv.slice(2);
  const write = args.includes(WRITE_FLAG);
  const reportPath = args.find((arg) => arg !== WRITE_FLAG) ?? DEFAULT_REPORT;
  const root = process.cwd();
  const json = readFileSync(reportPath, 'utf8');
  const statuses = parseReport(json);
  const reported = new Set([...statuses.keys()].map((file) => (isAbsolute(file) ? toPosixPath(root, file) : file)));
  const layers = new Set(LAYER_THRESHOLDS.map((threshold) => threshold.layer));
  const baseline = readBaseline(join(root, BASELINE_FILE), layers);
  if (baseline === undefined) {
    process.stdout.write(`AVISO: no existe ${BASELINE_FILE}: solo rigen los mínimos por capa\n`);
  }
  const run: Run = {
    root,
    reported,
    scope: scopeOf(json, root, statSync(reportPath).mtimeMs),
    baseline: baseline ?? new Map(),
  };
  const scores = scoreLayers(statuses, LAYER_THRESHOLDS);
  const failed = scores.filter((score) => !reportScore(run, score)).length;
  if (failed === 0) {
    updateBaseline(run, scores, write);
  }
  process.exitCode = failed === 0 ? 0 : 1;
}

main();
