// Mutation score por capa (§16.8): lee el reporte JSON de Stryker y compara cada capa con su umbral de
// scripts/quality-thresholds.ts. Una capa sin mutantes válidos solo se avisa (y no falla) si de verdad no tiene código:
// si todos sus mutantes son errores de compilación o de ejecución, o si tiene archivos .ts que el reporte no incluye,
// la corrida está rota y falla. Uso: node scripts/mutation-score.ts [reporte], desde la raíz del repositorio. Salida:
// 0 si todas cumplen; 1 si alguna no llega, si la corrida está rota, o si el reporte falta o es inválido.
import { readFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';

import { isMutatedSource, layerPrefix, parseReport, scoreLayers, type LayerScore } from './mutation-score/score.ts';
import { LAYER_THRESHOLDS } from './quality-thresholds.ts';
import { toPosixPath, walkFiles } from './tooling/files.ts';

const DEFAULT_REPORT = 'reports/mutation/mutation.json';

interface Run {
  readonly root: string;
  // Archivos del reporte, relativos a la raíz y con «/».
  readonly reported: ReadonlySet<string>;
}

// Archivos de la capa que Stryker tendría que haber mutado y no figuran en el reporte.
// Complejidad: O(f), f = archivos de la carpeta de la capa (búsqueda en un Set).
function unreportedSources(run: Run, score: LayerScore): number {
  const threshold = LAYER_THRESHOLDS.find((candidate) => candidate.layer === score.layer);
  if (threshold === undefined) {
    return 0;
  }
  let missing = 0;
  for (const file of walkFiles(join(run.root, layerPrefix(threshold)))) {
    const path = toPosixPath(run.root, file);
    missing += isMutatedSource(path) && !run.reported.has(path) ? 1 : 0;
  }
  return missing;
}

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

function reportScore(run: Run, score: LayerScore): boolean {
  if (score.score === undefined) {
    return reportUnscored(run, score);
  }
  const passed = score.score >= score.minimum;
  const verdict = passed ? 'ok' : 'FALLA';
  process.stdout.write(`${verdict}: ${score.layer} ${score.score.toFixed(2)} % (mínimo ${String(score.minimum)} %)\n`);
  return passed;
}

function main(): void {
  const reportPath = process.argv[2] ?? DEFAULT_REPORT;
  const root = process.cwd();
  const statuses = parseReport(readFileSync(reportPath, 'utf8'));
  const reported = new Set([...statuses.keys()].map((file) => (isAbsolute(file) ? toPosixPath(root, file) : file)));
  const run: Run = { root, reported };
  const failed = scoreLayers(statuses, LAYER_THRESHOLDS).filter((score) => !reportScore(run, score)).length;
  process.exitCode = failed === 0 ? 0 : 1;
}

main();
