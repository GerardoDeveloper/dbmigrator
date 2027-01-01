// Regla de «no bajar» del mutation score (015 FR-012 y T010): la base versionada guarda, por capa, el último puntaje
// aprobado. Una corrida no puede quedar debajo de la base ni del mínimo de §16.8; si sube, `--write-baseline` la sube.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

import type { LayerScore } from './score.ts';

const PERCENT = 100;
const DECIMALS = 2;
const SCALE = 10 ** DECIMALS;

/** Puntaje aprobado por capa, en porcentaje con dos decimales. */
export type Baseline = ReadonlyMap<string, number>;

/**
 * Redondea un porcentaje a dos decimales, como lo imprime el control.
 *
 * @param value - Porcentaje entre 0 y 100.
 * @returns El valor redondeado, el mismo que se compara y se guarda.
 */
export function roundScore(value: number): number {
  return Math.round(value * SCALE) / SCALE;
}

/**
 * Lee la base del archivo JSON (un objeto capa → porcentaje).
 *
 * @param path - Ruta del archivo de la base.
 * @param layers - Capas conocidas; una clave fuera de la lista es un error, no una capa nueva.
 * @returns La base, o `undefined` si el archivo no existe.
 * @throws {Error} Si el JSON no es un objeto, nombra una capa desconocida o trae un valor fuera de 0 a 100.
 */
export function readBaseline(path: string, layers: ReadonlySet<string>): Baseline | undefined {
  if (!existsSync(path)) {
    return undefined;
  }
  const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'));
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error(`base de mutación inválida en ${path}: no es un objeto capa → porcentaje`);
  }
  const baseline = new Map<string, number>();
  for (const [layer, value] of Object.entries(parsed)) {
    if (!layers.has(layer) || typeof value !== 'number' || !(value >= 0 && value <= PERCENT)) {
      throw new Error(`base de mutación inválida en ${path}: «${layer}» no es una capa con un porcentaje de 0 a 100`);
    }
    baseline.set(layer, value);
  }
  return baseline;
}

/**
 * Calcula la base nueva: el máximo entre la base y el puntaje de cada capa medida.
 *
 * @param baseline - Base actual.
 * @param scores - Puntajes de la corrida; las capas sin puntaje conservan su valor.
 * @returns La base nueva. Nunca baja un valor.
 */
export function raiseBaseline(baseline: Baseline, scores: readonly LayerScore[]): Baseline {
  const raised = new Map(baseline);
  for (const { layer, score } of scores) {
    if (score !== undefined) {
      raised.set(layer, Math.max(raised.get(layer) ?? 0, roundScore(score)));
    }
  }
  return raised;
}

/**
 * Escribe la base con las capas en orden alfabético, para que el diff de una subida sea de una línea.
 *
 * @param path - Ruta del archivo de la base.
 * @param baseline - Base a guardar.
 *
 * Efectos: reemplaza el archivo.
 */
export function writeBaseline(path: string, baseline: Baseline): void {
  const sorted = Object.fromEntries([...baseline].sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(path, `${JSON.stringify(sorted, null, 2)}\n`);
}
