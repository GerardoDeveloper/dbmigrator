// Umbrales por capa de §16.8 (fuente única): los usan vitest.config.ts (cobertura) y scripts/mutation-score.ts
// (mutation score de Stryker). `mutation: undefined` = la tabla no fija mutación para esa capa (renderer).
// `lib`, `shared`, `main` y `engine-host` no figuran en §16.8: sus mínimos los fija NC-001.16 (Gerardo, 2026-12-31),
// alto en `lib` y `shared` (como `application`) y medio en `main` y `engine-host` (como `infrastructure`).

/**
 * Umbrales de calidad de una capa, según §16.8 y NC-001.16. Porcentajes entre 0 y 100.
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
  // NC-001.16: las cuatro capas que §16.8 no nombra.
  { layer: 'lib', glob: 'src/backend/lib/**', lines: 95, branches: 90, mutation: 80 },
  { layer: 'shared', glob: 'src/backend/shared/**', lines: 95, branches: 90, mutation: 80 },
  { layer: 'main', glob: 'src/backend/main/**', lines: 85, branches: 80, mutation: 70 },
  { layer: 'engine-host', glob: 'src/backend/engine-host/**', lines: 85, branches: 80, mutation: 70 },
  { layer: 'renderer', glob: 'src/frontend/**', lines: 80, branches: 75, mutation: undefined },
];
