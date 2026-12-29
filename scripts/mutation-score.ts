// Mutation score por capa (§16.8): lee el reporte JSON de Stryker y compara cada capa con su umbral de
// scripts/quality-thresholds.ts. Una capa sin mutantes (todavía sin código) se avisa en una línea y no falla; apenas
// tiene código, cuenta. Uso: node scripts/mutation-score.ts [reporte]. Salida: 0 si todas cumplen; 1 si alguna no
// llega, o si el reporte falta o es inválido.
import { readFileSync } from 'node:fs';

import { parseReport, scoreLayers, type LayerScore } from './mutation-score/score.ts';
import { LAYER_THRESHOLDS } from './quality-thresholds.ts';

const DEFAULT_REPORT = 'reports/mutation/mutation.json';

function report(score: LayerScore): boolean {
  if (score.score === undefined) {
    process.stdout.write(`AVISO: ${score.layer} sin mutantes todavía (umbral ${String(score.minimum)} %)\n`);
    return true;
  }
  const passed = score.score >= score.minimum;
  const verdict = passed ? 'ok' : 'FALLA';
  process.stdout.write(`${verdict}: ${score.layer} ${score.score.toFixed(2)} % (mínimo ${String(score.minimum)} %)\n`);
  return passed;
}

function main(): void {
  const reportPath = process.argv[2] ?? DEFAULT_REPORT;
  const scores = scoreLayers(parseReport(readFileSync(reportPath, 'utf8')), LAYER_THRESHOLDS);
  const failed = scores.map(report).filter((passed) => !passed).length;
  process.exitCode = failed === 0 ? 0 : 1;
}

main();
