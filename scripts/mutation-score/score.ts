import type { LayerThreshold } from '../quality-thresholds.ts';

const DETECTED: ReadonlySet<string> = new Set(['Killed', 'Timeout']);
const UNDETECTED: ReadonlySet<string> = new Set(['Survived', 'NoCoverage']);
// Mutantes que Stryker no pudo evaluar: si una capa solo tiene estos, la corrida está rota, no vacía.
const ERRORED: ReadonlySet<string> = new Set(['CompileError', 'RuntimeError']);
const PERCENT = 100;

export interface LayerScore {
  readonly layer: string;
  readonly minimum: number;
  // undefined = la capa todavía no tiene mutantes válidos.
  readonly score: number | undefined;
  // Mutantes con error de compilación o de ejecución (no cuentan para el score).
  readonly errors: number;
}

interface Tally {
  detected: number;
  undetected: number;
  errors: number;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function statusesOf(entry: unknown): string[] {
  const mutants = isRecord(entry) ? entry['mutants'] : undefined;
  if (!Array.isArray(mutants)) {
    throw new Error('reporte de Stryker inválido: un archivo no tiene la lista «mutants»');
  }
  return mutants.map((mutant: unknown) => (isRecord(mutant) ? String(mutant['status']) : ''));
}

// Lee el reporte JSON de Stryker (esquema mutation-testing-report) y devuelve los estados por archivo.
// Errores: lanza si el reporte no tiene la forma esperada.
export function parseReport(json: string): Map<string, string[]> {
  const parsed: unknown = JSON.parse(json);
  const files = isRecord(parsed) ? parsed['files'] : undefined;
  if (!isRecord(files)) {
    throw new Error('reporte de Stryker inválido: falta «files»');
  }
  return new Map(Object.entries(files).map(([file, entry]) => [file.replaceAll('\\', '/'), statusesOf(entry)]));
}

// Carpeta de la capa («src/backend/domain/») a partir de su glob de §16.8.
export function layerPrefix(threshold: LayerThreshold): string {
  return threshold.glob.replace('**', '');
}

function layerOf(file: string, thresholds: readonly LayerThreshold[]): string | undefined {
  return thresholds.find((threshold) => file.startsWith(layerPrefix(threshold)))?.layer;
}

function tally(statusesByFile: ReadonlyMap<string, readonly string[]>, thresholds: readonly LayerThreshold[]) {
  const tallies = new Map<string, Tally>();
  for (const [file, statuses] of statusesByFile) {
    const layer = layerOf(file, thresholds);
    if (layer === undefined) {
      continue;
    }
    const current = tallies.get(layer) ?? { detected: 0, undetected: 0, errors: 0 };
    for (const status of statuses) {
      current.detected += DETECTED.has(status) ? 1 : 0;
      current.undetected += UNDETECTED.has(status) ? 1 : 0;
      current.errors += ERRORED.has(status) ? 1 : 0;
    }
    tallies.set(layer, current);
  }
  return tallies;
}

// Mutation score de Stryker por capa: detectados / (detectados + no detectados); los mutantes ignorados o con error
// de compilación no cuentan. Complejidad: O(m), m = mutantes del reporte (las capas son una lista fija).
export function scoreLayers(
  statusesByFile: ReadonlyMap<string, readonly string[]>,
  thresholds: readonly LayerThreshold[],
): LayerScore[] {
  const tallies = tally(statusesByFile, thresholds);
  return thresholds.flatMap(({ layer, mutation }) => {
    if (mutation === undefined) {
      return [];
    }
    const counts = tallies.get(layer);
    const total = counts === undefined ? 0 : counts.detected + counts.undetected;
    const score = counts === undefined || total === 0 ? undefined : (counts.detected / total) * PERCENT;
    return [{ layer, minimum: mutation, score, errors: counts?.errors ?? 0 }];
  });
}

// Archivo que Stryker muta según stryker.config.mjs: TypeScript en cualquier extensión, sin declaraciones ni specs.
export function isMutatedSource(file: string): boolean {
  return /\.[mc]?ts$/.test(file) && !/\.d\.[mc]?ts$/.test(file) && !file.endsWith('.spec.ts');
}
