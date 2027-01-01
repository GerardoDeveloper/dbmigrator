// Mutation score por capa (§16.8): lee el reporte JSON de Stryker y compara cada capa con su umbral de
// scripts/quality-thresholds.ts. Un reporte vale como corrida de una capa solo si trae todos sus archivos con código y es
// del código actual (mutation-score/completeness.ts); si no, la capa falla. Una capa sin mutantes válidos solo se avisa (y
// no falla) si de verdad no tiene código: si todos sus mutantes son errores o están ignorados, la corrida no midió nada.
// Un archivo de solo tipos (un puerto) no genera mutantes y Stryker 10.2 no lo lista: no cuenta (mutation-score/runtime.ts).
// Uso: node scripts/mutation-score.ts [--write-baseline] [reporte], desde la raíz del repositorio. Salida: 0 si todas
// cumplen; 1 si alguna no llega, si la corrida está rota o es incompleta, o si el reporte o la base faltan o son inválidos.
// Regla de «no bajar» (015 FR-012, T010): cada capa tampoco puede quedar debajo de su puntaje en
// scripts/mutation-baseline.json; con --write-baseline, una corrida aprobada sube la base (nunca la baja).
// Con DBM_MUTATION_LAYER=<capa> (la corrida de una sola capa de `make test-mutation LAYER=<capa>`, que también restringe
// Stryker en stryker.config.mjs) se evalúa solo esa capa, --write-baseline cambia solo su clave y la salida empieza
// diciendo que la corrida fue parcial y de qué capa. Con o sin capa, un archivo de src/ que la corrida completa muta y
// que no está en ninguna capa hace fallar el control y se nombra (mutation-score/layers.ts, `unownedFiles`).
import { readFileSync, statSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';

import { raiseBaseline, readBaseline, roundScore, writeBaseline, type Baseline } from './mutation-score/baseline.ts';
import { layerGaps, type LayerGaps, type ReportEvidence } from './mutation-score/completeness.ts';
import { scopeOf } from './mutation-score/scope.ts';
import { layerPrefix, mutationLayer, unownedFiles, unownedMessage } from './mutation-score/layers.ts';
import { readReport, scoreLayers, statusesOf, type LayerResult } from './mutation-score/score.ts';
import { LAYER_THRESHOLDS, type LayerThreshold } from './quality-thresholds.ts';
import { toPosixPath } from './tooling/files.ts';

const DEFAULT_REPORT = 'reports/mutation/mutation.json';
const BASELINE_FILE = 'scripts/mutation-baseline.json';
const WRITE_FLAG = '--write-baseline';
const LAYER_ENV = 'DBM_MUTATION_LAYER';

/** Datos de una corrida del control: el reporte, su alcance y la base. */
interface Run extends ReportEvidence {
  /** Último puntaje aprobado por capa (vacío si todavía no hay base). */
  readonly baseline: Baseline;
}

/**
 * Informa por qué el reporte no vale como corrida de una capa.
 *
 * @param layer - Nombre de la capa.
 * @param gaps - Archivos faltantes y cambiados de la capa (ver `layerGaps`).
 * @returns `true` si no hay ninguno; `false` si hay alguno.
 *
 * Efectos: escribe en stdout una línea «FALLA» por cada tipo de hueco.
 *
 * Por qué: una corrida de parte de la capa, o de una versión vieja de su código, no dice nada de la capa actual. Vale
 * igual para una capa con score que para una sin mutantes.
 */
function reportGaps(layer: string, gaps: LayerGaps): boolean {
  if (gaps.missing > 0) {
    process.stdout.write(`FALLA: ${layer} tiene ${String(gaps.missing)} archivo(s) fuera del reporte de Stryker\n`);
  }
  if (gaps.stale > 0) {
    process.stdout.write(
      `FALLA: ${layer} tiene ${String(gaps.stale)} archivo(s) que cambiaron después del reporte de Stryker\n`,
    );
  }
  return gaps.missing === 0 && gaps.stale === 0;
}

/**
 * Decide el estado de una capa sin score (sin mutantes válidos) y lo informa.
 *
 * @param score - Capa sin score (`score.score` es `undefined`), con su conteo de errores e ignorados.
 * @returns `false` si la capa tiene mutantes con error o ignorados y ninguno válido: la corrida no midió nada. `true`
 * si la capa no tiene mutantes: solo avisa.
 *
 * Efectos: escribe en stdout una línea «FALLA» o «AVISO».
 */
function reportUnscored(score: LayerResult): boolean {
  if (score.errors > 0) {
    process.stdout.write(`FALLA: ${score.layer} con ${String(score.errors)} mutantes con error y ninguno válido\n`);
    return false;
  }
  if (score.ignored > 0) {
    process.stdout.write(`FALLA: ${score.layer} con ${String(score.ignored)} mutantes ignorados y ninguno válido\n`);
    return false;
  }
  process.stdout.write(`AVISO: ${score.layer} sin mutantes todavía (umbral ${String(score.minimum)} %)\n`);
  return true;
}

/**
 * Informa el score de una capa frente a su mínimo y a su base.
 *
 * @param run - Corrida con la base.
 * @param score - Capa con score.
 * @param complete - `true` si el reporte vale como corrida de la capa (ver `reportGaps`).
 * @returns `true` si la corrida es completa, el score sin redondear llega al mínimo y, redondeado como se imprime y se
 * guarda, no queda debajo de la base de la capa (cuando la tiene).
 *
 * Efectos: escribe en stdout una línea por capa y, si bajó de su base, una segunda que lo dice.
 *
 * Por qué: el mínimo se compara sin redondear (79,996 % no llega a 80 %); la base se guarda con dos decimales, así que
 * se compara con el score redondeado igual, para que la misma corrida que la escribió vuelva a pasar.
 */
function reportMeasured(run: Run, score: LayerResult & { readonly score: number }, complete: boolean): boolean {
  const shown = roundScore(score.score);
  const base = run.baseline.get(score.layer);
  const belowBase = base !== undefined && shown < base;
  const passed = complete && score.score >= score.minimum && !belowBase;
  const against = base === undefined ? '' : `, base ${base.toFixed(2)} %`;
  process.stdout.write(
    `${passed ? 'ok' : 'FALLA'}: ${score.layer} ${shown.toFixed(2)} % (mínimo ${String(score.minimum)} %${against})\n`,
  );
  if (belowBase) {
    process.stdout.write(`FALLA: ${score.layer} bajó de su base: el puntaje no puede bajar entre versiones (FR-012)\n`);
  }
  return passed;
}

/**
 * Informa una capa: primero si el reporte la cubre entera y es actual, después su score o su falta de mutantes.
 *
 * @param run - Corrida con la raíz, los archivos del reporte y la base.
 * @param score - Capa con su score y su mínimo.
 * @returns `true` si la capa aprueba. Sin score, aprueba solo si no tiene mutantes con error o ignorados y el reporte la
 * cubre entera (`reportUnscored`).
 *
 * Efectos: escribe en stdout las fallas de cobertura o de mutantes y el puntaje de la capa.
 * Complejidad: la de `layerGaps` sobre la carpeta de la capa.
 */
function reportScore(run: Run, score: LayerResult): boolean {
  const threshold = LAYER_THRESHOLDS.find((candidate) => candidate.layer === score.layer);
  const complete = threshold === undefined || reportGaps(score.layer, layerGaps(run, layerPrefix(threshold)));
  if (score.score === undefined) {
    return reportUnscored(score) && complete;
  }
  return reportMeasured(run, { ...score, score: score.score }, complete);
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
function updateBaseline(run: Run, scores: readonly LayerResult[], write: boolean): void {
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

/** Opciones de la línea de comandos. */
interface Options {
  /** Ruta del reporte de Stryker. */
  readonly reportPath: string;
  /** `--write-baseline`: una corrida aprobada sube la base. */
  readonly write: boolean;
}

/**
 * Lee las opciones de la línea de comandos.
 *
 * @param args - Argumentos después del script.
 * @returns Las opciones; sin reporte, `DEFAULT_REPORT`.
 * @throws {Error} Si un argumento empieza con «--» y no es `--write-baseline`, o si hay más de un reporte.
 */
function parseArgs(args: readonly string[]): Options {
  const flags = new Set(args.filter((arg) => arg.startsWith('--')));
  const paths = args.filter((arg) => !arg.startsWith('--'));
  const unknown = [...flags].filter((flag) => flag !== WRITE_FLAG);
  if (unknown.length > 0 || paths.length > 1) {
    throw new Error(`uso: node scripts/mutation-score.ts [${WRITE_FLAG}] [reporte]`);
  }
  return { reportPath: paths[0] ?? DEFAULT_REPORT, write: flags.has(WRITE_FLAG) };
}

/**
 * Lee el reporte y la base, y arma la corrida.
 *
 * @param reportPath - Ruta del reporte de Stryker.
 * @returns La corrida (raíz = directorio de trabajo, archivos del reporte, alcance, fecha y base) y los estados de los
 * mutantes por archivo.
 * @throws {Error} Si el reporte o la base son inválidos (ver `readReport` y `readBaseline`), o si el reporte no existe
 * (lo lanza `readFileSync`).
 *
 * Efectos: lee el reporte, su fecha y la base; si falta la base, lo avisa en stdout. La raíz es el directorio de trabajo,
 * así que el control se corre desde la raíz del repositorio.
 */
function loadRun(reportPath: string): { run: Run; statuses: ReturnType<typeof statusesOf> } {
  const root = process.cwd();
  // Un solo parseo: los estados y el alcance salen del mismo reporte validado.
  const report = readReport(readFileSync(reportPath, 'utf8'));
  const statuses = statusesOf(report);
  const reported = new Set([...statuses.keys()].map((file) => (isAbsolute(file) ? toPosixPath(root, file) : file)));
  const baseline = readBaseline(join(root, BASELINE_FILE), new Set(LAYER_THRESHOLDS.map((t) => t.layer)));
  if (baseline === undefined) {
    process.stdout.write(`AVISO: no existe ${BASELINE_FILE}: solo rigen los mínimos por capa\n`);
  }
  const run: Run = {
    root,
    reported,
    scope: scopeOf(report, root),
    writtenAtMs: statSync(reportPath).mtimeMs,
    baseline: baseline ?? new Map(),
  };
  return { run, statuses };
}

/**
 * Elige las capas que evalúa la corrida y, si es de una sola, lo dice.
 *
 * @param layer - Valor de `DBM_MUTATION_LAYER`; vacío o `undefined` = todas.
 * @returns Todas las capas de `LAYER_THRESHOLDS`, o solo la pedida.
 * @throws {Error} Si `layer` no es una capa con mutación (ver `mutationLayer`).
 *
 * Efectos: con una capa, escribe en stdout que la corrida es parcial, cuál es la capa y de qué variable salió.
 * Por qué: la corrida de una capa no trae los archivos de las demás; evaluarlas las daría por incompletas. Y su «ok» no
 * puede leerse como el de una corrida completa: por eso lo avisa siempre que la variable tenga valor. `test-mutation.sh`
 * la borra del entorno al empezar y la pone solo si se pidió una capa; este control no la borra, así que una corrida a
 * mano con la variable exportada también avisa.
 */
function selectedLayers(layer: string | undefined): readonly LayerThreshold[] {
  if (layer === undefined || layer === '') {
    return LAYER_THRESHOLDS;
  }
  const threshold = mutationLayer(layer);
  process.stdout.write(`AVISO: corrida parcial: solo la capa ${threshold.layer} (${LAYER_ENV}=${threshold.layer})\n`);
  return [threshold];
}

/**
 * Punto de entrada: lee el reporte de Stryker, calcula el score por capa y fija el código de salida.
 *
 * Uso: `node scripts/mutation-score.ts [--write-baseline] [reporte]`, desde la raíz.
 * Código de salida: 0 si todas las capas cumplen; 1 si alguna no llega a su mínimo o a su base, si la corrida está
 * rota o incompleta, si un archivo mutable de `src/` no está en ninguna capa, si el reporte o la base son inválidos o si
 * una opción es desconocida. Un reporte o una base inválidos lanzan antes de calcular: no hay score parcial. Si falta la
 * base, avisa y rigen solo los mínimos. Con `DBM_MUTATION_LAYER`, avisa que la corrida es parcial y todo eso vale solo
 * para esa capa; una capa desconocida lanza (sale con 1).
 *
 * Efectos: escribe en stdout; recorre `src/`. Con `--write-baseline` y todo aprobado, reemplaza `BASELINE_FILE`.
 * Complejidad: O(f + m); f = archivos de `src/`, m = mutantes del reporte.
 */
function main(): void {
  const options = parseArgs(process.argv.slice(2));
  const { run, statuses } = loadRun(options.reportPath);
  const scores = scoreLayers(statuses, selectedLayers(process.env[LAYER_ENV]));
  const unowned = unownedFiles(run.root);
  if (unowned.length > 0) {
    process.stdout.write(unownedMessage(unowned));
  }
  const failed = scores.filter((score) => !reportScore(run, score)).length + unowned.length;
  if (failed === 0) {
    updateBaseline(run, scores, options.write);
  }
  process.exitCode = failed === 0 ? 0 : 1;
}

main();
