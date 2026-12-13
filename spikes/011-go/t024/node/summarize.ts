/**
 * Resume `results/t024-runs.jsonl` en una tabla Markdown y aplica el criterio
 * de T029: se pasa a Go (bombeo directo) solo si frente a la ruta mixta hay
 * ganancia >= 1,5x en filas/s o CPU de cliente <= 0,5x.
 *
 * Uso: node summarize.ts RUTA_DEL_JSONL
 */
import { readFileSync } from 'node:fs';
import process from 'node:process';

const SPEEDUP_MIN = 1.5;
const CPU_RATIO_MAX = 0.5;
const MIXED = 'mixed';
const DIRECT = 'direct-binary';
const HALF = 2;

type Run = {
  table: string; route: string; warmup: boolean; rows_per_s: number; client_cpu_ms: number;
  go_cpu_ms: number; node_cpu_ms: number; rss_mb: number; pg_cpu_ms: number; wall_ms: number;
};

/**
 * Calcula la mediana de una lista de numeros.
 *
 * @param xs - Valores (al menos uno).
 * @returns La mediana.
 */
function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / HALF);
  return s.length % HALF ? (s[mid] as number) : ((s[mid - 1] as number) + (s[mid] as number)) / HALF;
}

/**
 * Resume las corridas de una tabla y ruta.
 *
 * @param runs - Corridas medidas (sin calentamiento).
 * @returns Medianas y rango de filas/s, y medianas de CPU y memoria.
 */
function stats(runs: Run[]) {
  const rps = runs.map((r) => r.rows_per_s);
  return {
    n: runs.length, rps: median(rps), rpsMin: Math.min(...rps), rpsMax: Math.max(...rps),
    cpu: median(runs.map((r) => r.client_cpu_ms)), goCpu: median(runs.map((r) => r.go_cpu_ms)),
    nodeCpu: median(runs.map((r) => r.node_cpu_ms)), rss: median(runs.map((r) => r.rss_mb)),
    pgCpu: median(runs.map((r) => r.pg_cpu_ms)), wall: median(runs.map((r) => r.wall_ms)),
  };
}

/**
 * Imprime la tabla de una tabla de datos y su veredicto.
 *
 * @param table - Nombre de la tabla.
 * @param runs - Todas las corridas medidas de esa tabla.
 * @returns El texto Markdown.
 */
function report(table: string, runs: Run[]): string {
  const routes = [...new Set(runs.map((r) => r.route))];
  const by = Object.fromEntries(routes.map((r) => [r, stats(runs.filter((x) => x.route === r))]));
  const lines = [`### ${table}`, '', '| Ruta | n | filas/s (mediana, min-max) | CPU cliente ms (Go + Node) | RSS pico suma MB | CPU PG ms |', '|---|---|---|---|---|---|'];
  for (const r of routes) {
    const s = by[r]!;
    lines.push(`| ${r} | ${s.n} | ${s.rps} (${s.rpsMin}-${s.rpsMax}) | ${s.cpu} (${s.goCpu} + ${s.nodeCpu}) | ${s.rss} | ${s.pgCpu} |`);
  }
  const d = by[DIRECT]!;
  const m = by[MIXED]!;
  const speedup = d.rps / m.rps;
  const cpuRatio = d.cpu / m.cpu;
  const go = speedup >= SPEEDUP_MIN || cpuRatio <= CPU_RATIO_MAX;
  lines.push('', `directo(binario)/mixta: filas/s ${speedup.toFixed(2)}x, CPU ${cpuRatio.toFixed(2)}x, RSS ${(d.rss / m.rss).toFixed(2)}x -> criterio T029: ${go ? 'CUMPLE (pasar a Go)' : 'NO cumple (queda en TS)'}`, '');
  return lines.join('\n');
}

/**
 * Punto de entrada: lee el JSONL y agrupa por tabla.
 *
 * @returns Nada; escribe el Markdown por stdout.
 */
function main(): void {
  const file = process.argv[2];
  if (!file) throw new TypeError('uso: node summarize.ts RUTA');
  const runs = readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((r) => r.route && r.table && !r.warmup) as Run[];
  for (const table of [...new Set(runs.map((r) => r.table))]) process.stdout.write(`${report(table, runs.filter((r) => r.table === table))}\n`);
}

main();
