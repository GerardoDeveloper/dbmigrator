import type { LayerThreshold } from '../quality-thresholds.ts';

const DETECTED: ReadonlySet<string> = new Set(['Killed', 'Timeout']);
const UNDETECTED: ReadonlySet<string> = new Set(['Survived', 'NoCoverage']);
// Mutantes que Stryker no pudo evaluar: si una capa solo tiene estos, la corrida está rota, no vacía.
const ERRORED: ReadonlySet<string> = new Set(['CompileError', 'RuntimeError']);
const PERCENT = 100;

/**
 * Resultado de una capa: su score frente al mínimo y los mutantes con error.
 */
export interface LayerScore {
  /** Nombre de la capa, como en `LAYER_THRESHOLDS`. */
  readonly layer: string;
  /** Porcentaje mínimo que exige §16.8, entre 0 y 100. */
  readonly minimum: number;
  /** Porcentaje detectado, entre 0 y 100. `undefined` = la capa todavía no tiene mutantes válidos. */
  readonly score: number | undefined;
  /** Mutantes con error de compilación o de ejecución. No cuentan para el score. */
  readonly errors: number;
}

/** Conteos de una capa mientras se recorren sus archivos. */
interface Tally {
  detected: number;
  undetected: number;
  errors: number;
}

/**
 * Indica si un valor es un objeto común (no `null` ni arreglo).
 *
 * @param value - Valor a revisar, sin tipo conocido.
 * @returns `true` si `value` es un objeto que se puede leer por clave.
 */
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Extrae el estado de cada mutante de un archivo del reporte.
 *
 * @param entry - Entrada de `files` del reporte, con su lista `mutants`.
 * @returns Un estado por mutante (`Killed`, `Survived`…). Vacío si el archivo no tiene mutantes.
 * @throws {Error} Si la entrada no tiene una lista `mutants`.
 */
function statusesOf(entry: unknown): string[] {
  const mutants = isRecord(entry) ? entry['mutants'] : undefined;
  if (!Array.isArray(mutants)) {
    throw new Error('reporte de Stryker inválido: un archivo no tiene la lista «mutants»');
  }
  return mutants.map((mutant: unknown) => (isRecord(mutant) ? String(mutant['status']) : ''));
}

/**
 * Lee el reporte JSON de Stryker (esquema mutation-testing-report) y devuelve los estados por archivo.
 *
 * @param json - Contenido del reporte, tal como lo escribió Stryker.
 * @returns Mapa de ruta de archivo (con «/») a la lista de estados de sus mutantes.
 * @throws {SyntaxError} Si `json` no es JSON válido.
 * @throws {Error} Si falta `files` o un archivo no tiene la lista `mutants`.
 *
 * Por qué: las rutas se normalizan a «/» para que coincidan con las del repositorio en Windows.
 */
export function parseReport(json: string): Map<string, string[]> {
  const parsed: unknown = JSON.parse(json);
  const files = isRecord(parsed) ? parsed['files'] : undefined;
  if (!isRecord(files)) {
    throw new Error('reporte de Stryker inválido: falta «files»');
  }
  return new Map(Object.entries(files).map(([file, entry]) => [file.replaceAll('\\', '/'), statusesOf(entry)]));
}

/**
 * Obtiene la carpeta de una capa a partir de su glob de §16.8.
 *
 * @param threshold - Umbral de la capa, con su glob.
 * @returns La carpeta con «/» final, por ejemplo `src/backend/domain/`.
 */
export function layerPrefix(threshold: LayerThreshold): string {
  return threshold.glob.replace('**', '');
}

/**
 * Encuentra la capa a la que pertenece un archivo.
 *
 * @param file - Ruta del archivo, con «/».
 * @param thresholds - Capas, en orden.
 * @returns El nombre de la primera capa cuya carpeta es prefijo del archivo, o `undefined` si ninguna.
 */
function layerOf(file: string, thresholds: readonly LayerThreshold[]): string | undefined {
  return thresholds.find((threshold) => file.startsWith(layerPrefix(threshold)))?.layer;
}

/**
 * Suma los estados de los mutantes de cada capa.
 *
 * @param statusesByFile - Estados de los mutantes, por archivo.
 * @param thresholds - Capas que cuentan.
 * @returns Un conteo por capa que tenga archivos en el reporte. Los archivos fuera de todas las capas se ignoran.
 */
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

/**
 * Calcula el mutation score de cada capa con mutación fijada en §16.8.
 *
 * @param statusesByFile - Estados de los mutantes, por archivo.
 * @param thresholds - Capas con su mínimo. Las que no fijan mutación (`mutation: undefined`) se omiten.
 * @returns Un resultado por capa con mutación. Score = detectados / (detectados + no detectados) en %.
 *
 * Por qué: los mutantes ignorados o con error de compilación no cuentan para el porcentaje. Los errores se
 * informan aparte, porque una capa solo con errores tiene una corrida rota, no una capa vacía.
 * Complejidad: O(m), m = mutantes del reporte (las capas son una lista fija).
 */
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

/**
 * Indica si Stryker debe mutar un archivo, según la configuración del repositorio.
 *
 * @param file - Ruta del archivo.
 * @returns `true` para `.ts`, `.mts` y `.cts` que no son declaraciones (`.d.ts`) ni pruebas (`.spec.ts`).
 *
 * Por qué: debe coincidir con stryker.config.mjs. Si no coincide, `mutation-score` marcaría archivos que
 * Stryker nunca mutó como faltantes.
 */
export function isMutatedSource(file: string): boolean {
  return /\.[mc]?ts$/.test(file) && !/\.d\.[mc]?ts$/.test(file) && !file.endsWith('.spec.ts');
}
