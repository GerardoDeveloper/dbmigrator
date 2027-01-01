import { z } from 'zod';

import type { LayerThreshold } from '../quality-thresholds.ts';

// Estados finales que escribe Stryker (esquema mutation-testing-report). Es la lista de lo permitido: un estado fuera de
// ella, ausente o que no es texto invalida el reporte, porque no se sabe si el mutante se detectó. «Pending» no está: un
// reporte con mutantes sin evaluar no es el de una corrida terminada.
const STATUSES = ['Killed', 'Timeout', 'Survived', 'NoCoverage', 'CompileError', 'RuntimeError', 'Ignored'] as const;
type MutantStatus = (typeof STATUSES)[number];
const DETECTED: ReadonlySet<MutantStatus> = new Set(['Killed', 'Timeout']);
const UNDETECTED: ReadonlySet<MutantStatus> = new Set(['Survived', 'NoCoverage']);
// Mutantes que Stryker no pudo evaluar: si una capa solo tiene estos, la corrida está rota, no vacía.
const ERRORED: ReadonlySet<MutantStatus> = new Set(['CompileError', 'RuntimeError']);
const PERCENT = 100;

// Forma mínima del reporte que usa el control; las demás claves de Stryker se descartan. `projectRoot` y `config` se
// conservan sin validar: los lee scope.ts, que ante cualquier forma inesperada deja el alcance vacío en vez de rechazar.
const REPORT_SCHEMA = z.object({
  files: z.record(z.string(), z.object({ mutants: z.array(z.object({ status: z.enum(STATUSES) })) })),
  projectRoot: z.unknown().optional(),
  config: z.unknown().optional(),
});

/** Reporte de Stryker ya parseado y validado contra `REPORT_SCHEMA`. */
export type StrykerReport = z.infer<typeof REPORT_SCHEMA>;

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

/** Resultado de una capa con el conteo de mutantes ignorados, que no cuentan para el score ni son errores. */
export interface LayerResult extends LayerScore {
  /** Mutantes `Ignored`. Una capa con mutantes y todos ignorados no está vacía: su corrida no midió nada. */
  readonly ignored: number;
}

/** Conteos de una capa mientras se recorren sus archivos. */
interface Tally {
  detected: number;
  undetected: number;
  errors: number;
  ignored: number;
}

/**
 * Parsea el reporte JSON de Stryker (esquema mutation-testing-report) y lo valida.
 *
 * @param json - Contenido del reporte, tal como lo escribió Stryker.
 * @returns El reporte validado, con `files`, `projectRoot` y `config`.
 * @throws {SyntaxError} Si `json` no es JSON válido.
 * @throws {Error} Si falta `files`, un archivo no tiene la lista `mutants` o un mutante no trae un estado final de
 * Stryker (ausente, mal escrito, `Pending` o que no es texto).
 *
 * Por qué: un estado desconocido no se puede contar ni como detectado ni como no detectado: el reporte entero se
 * rechaza en el borde.
 * Complejidad: O(r); n = r, tamaño del reporte.
 */
export function readReport(json: string): StrykerReport {
  const parsed = REPORT_SCHEMA.safeParse(JSON.parse(json));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const where = issue === undefined ? '' : ` en «${issue.path.join('.')}»`;
    throw new Error(`reporte de Stryker inválido${where}: ${issue?.message ?? 'forma desconocida'}`);
  }
  return parsed.data;
}

/**
 * Obtiene los estados de los mutantes por archivo de un reporte ya validado.
 *
 * @param report - Reporte validado (ver `readReport`).
 * @returns Mapa de ruta de archivo (con «/») a la lista de estados de sus mutantes.
 *
 * Por qué: las rutas se normalizan a «/» para que coincidan con las del repositorio en Windows.
 * Complejidad: O(m); n = m, mutantes del reporte.
 */
export function statusesOf(report: StrykerReport): Map<string, MutantStatus[]> {
  return new Map(
    Object.entries(report.files).map(([file, entry]) => [
      file.replaceAll('\\', '/'),
      entry.mutants.map((mutant) => mutant.status),
    ]),
  );
}

/**
 * Lee el reporte JSON de Stryker y devuelve los estados por archivo: `readReport` seguido de `statusesOf`.
 *
 * @param json - Contenido del reporte, tal como lo escribió Stryker.
 * @returns Mapa de ruta de archivo (con «/») a la lista de estados de sus mutantes.
 * @throws {SyntaxError} Si `json` no es JSON válido.
 * @throws {Error} Si el reporte no tiene la forma de `REPORT_SCHEMA` (ver `readReport`).
 *
 * Complejidad: O(r); n = r, tamaño del reporte.
 */
export function parseReport(json: string): Map<string, MutantStatus[]> {
  return statusesOf(readReport(json));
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
function tally(statusesByFile: ReadonlyMap<string, readonly MutantStatus[]>, thresholds: readonly LayerThreshold[]) {
  const tallies = new Map<string, Tally>();
  for (const [file, statuses] of statusesByFile) {
    const layer = layerOf(file, thresholds);
    if (layer === undefined) {
      continue;
    }
    const current = tallies.get(layer) ?? { detected: 0, undetected: 0, errors: 0, ignored: 0 };
    for (const status of statuses) {
      current.detected += DETECTED.has(status) ? 1 : 0;
      current.undetected += UNDETECTED.has(status) ? 1 : 0;
      current.errors += ERRORED.has(status) ? 1 : 0;
      current.ignored += status === 'Ignored' ? 1 : 0;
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
  statusesByFile: ReadonlyMap<string, readonly MutantStatus[]>,
  thresholds: readonly LayerThreshold[],
): LayerResult[] {
  const tallies = tally(statusesByFile, thresholds);
  return thresholds.flatMap(({ layer, mutation }) => {
    if (mutation === undefined) {
      return [];
    }
    const counts = tallies.get(layer);
    const total = counts === undefined ? 0 : counts.detected + counts.undetected;
    // Multiplicar antes de dividir: con una sola división, un score exacto (20000 de 25000) da justo el mínimo y uno
    // debajo nunca se redondea hasta él, así el mínimo se compara sin redondear.
    const score = counts === undefined || total === 0 ? undefined : (counts.detected * PERCENT) / total;
    return [{ layer, minimum: mutation, score, errors: counts?.errors ?? 0, ignored: counts?.ignored ?? 0 }];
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
