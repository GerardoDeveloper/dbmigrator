// Regla de «no bajar» del mutation score (015 FR-012 y T010): la base versionada guarda, por capa, el último puntaje
// aprobado. Una corrida no puede quedar debajo de la base ni del mínimo de §16.8; si sube, `--write-baseline` la sube.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

import { z } from 'zod';

import type { LayerScore } from './score.ts';

const PERCENT = 100;
const DECIMALS = 2;
const SCALE = 10 ** DECIMALS;
// Un objeto plano capa → porcentaje de 0 a 100; cualquier otra forma es una base dañada.
const BASELINE_SCHEMA = z.record(z.string(), z.number().min(0).max(PERCENT));
// Textos JSON del archivo. En un JSON válido cuyos valores son todos números, cada texto es una clave.
const JSON_STRING = /"(?:[^"\\]|\\.)*"/g;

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
 * Parsea el texto de la base y lo valida en el borde.
 *
 * @param path - Ruta del archivo, para nombrarlo en el error.
 * @param text - Contenido completo del archivo.
 * @returns El objeto capa → porcentaje, sin capas repetidas.
 * @throws {Error} «base de mutación inválida en `<ruta>`» si el texto no es JSON (por ejemplo, cortado a la mitad), si no
 * es un objeto de porcentajes de 0 a 100 o si repite una clave.
 *
 * Por qué: `JSON.parse` se queda en silencio con el último valor de una clave repetida, y eso puede bajar la base
 * (un conflicto de fusión mal resuelto). Como todos los valores son números, contar los textos del archivo cuenta las
 * claves tal como están escritas, y si hay más que en el objeto, alguna se repite.
 * Complejidad: O(c); n = c, caracteres del archivo.
 */
function parseBaseline(path: string, text: string): Record<string, number> {
  /**
   * Arma el error de una base inválida, con la ruta del archivo y el motivo.
   *
   * @param reason - Motivo corto en español, sin la ruta (por ejemplo, «repite una capa»).
   * @returns El `Error` listo para lanzar, con el mensaje que nombra el archivo.
   */
  const invalid = (reason: string): Error => new Error(`base de mutación inválida en ${path}: ${reason}`);
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw invalid('no es JSON válido (¿archivo cortado?)');
  }
  const parsed = BASELINE_SCHEMA.safeParse(json);
  if (!parsed.success) {
    throw invalid('no es un objeto capa → porcentaje de 0 a 100');
  }
  if ((text.match(JSON_STRING) ?? []).length !== Object.keys(parsed.data).length) {
    throw invalid('repite una capa');
  }
  return parsed.data;
}

/**
 * Lee la base del archivo JSON (un objeto capa → porcentaje).
 *
 * @param path - Ruta del archivo de la base.
 * @param layers - Capas conocidas; una clave fuera de la lista es un error, no una capa nueva.
 * @returns La base, o `undefined` si el archivo no existe.
 * @throws {Error} Si el archivo no es JSON, no es un objeto, repite una capa, nombra una capa desconocida o trae un
 * valor fuera de 0 a 100. El mensaje nombra el archivo.
 * Complejidad: O(c); n = c, caracteres del archivo.
 */
export function readBaseline(path: string, layers: ReadonlySet<string>): Baseline | undefined {
  if (!existsSync(path)) {
    return undefined;
  }
  const baseline = new Map<string, number>();
  for (const [layer, value] of Object.entries(parseBaseline(path, readFileSync(path, 'utf8')))) {
    if (!layers.has(layer)) {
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
