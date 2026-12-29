// Umbrales por capa de §16.8 (fuente única): los usan vitest.config.ts (cobertura) y scripts/mutation-score.ts
// (mutation score de Stryker). `mutation: undefined` = la tabla no fija mutación para esa capa (renderer).
// `lib` no figura: §16.8 no la incluye y NC-015.8 solo fija el 80 % para la lib de Go, Java y Rust (duda abierta).

/**
 * Umbrales de calidad de una capa, según §16.8. Porcentajes entre 0 y 100.
 */
export interface LayerThreshold {
  /** Nombre de la capa (`domain`, `application`…). */
  readonly layer: string;
  /** Glob de la carpeta de la capa, relativo a la raíz. */
  readonly glob: string;
  /** Cobertura mínima de líneas. */
  readonly lines: number;
  /** Cobertura mínima de ramas. */
  readonly branches: number;
  /** Mutation score mínimo. `undefined` = la tabla no fija mutación para esa capa. */
  readonly mutation: number | undefined;
}

/**
 * Umbrales por capa. Fuente única: la usan la configuración de cobertura y `scripts/mutation-score.ts`.
 *
 * Por qué: un solo lugar evita que la cobertura y el mutation score se fijen dos veces con valores distintos.
 */
export const LAYER_THRESHOLDS: readonly LayerThreshold[] = [
  { layer: 'domain', glob: 'src/backend/domain/**', lines: 98, branches: 95, mutation: 85 },
  { layer: 'application', glob: 'src/backend/application/**', lines: 95, branches: 90, mutation: 80 },
  { layer: 'infrastructure', glob: 'src/backend/infrastructure/**', lines: 85, branches: 80, mutation: 70 },
  { layer: 'plugins', glob: 'src/backend/plugins/**', lines: 85, branches: 80, mutation: 70 },
  { layer: 'renderer', glob: 'src/frontend/**', lines: 80, branches: 75, mutation: undefined },
];
